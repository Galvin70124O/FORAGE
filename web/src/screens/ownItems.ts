// The person's own shopping items (salt, soap), kept in their account. Each change is answered with all of them, which
// stands until the list itself is loaded again. Home, I bought and Shopping each load it their own way, so what was
// answered is kept with the list it changed: putting the list away and back (a food is picked, a tablet is turned) loses
// nothing, and a new list wins by itself.
import { useRef, useState } from "react";
import { GIVE_UP_AFTER_MS } from "../api/resource";
import type { components } from "../api/schema";
import { useWrite } from "../api/useWrite";
import { useSession, type Person } from "../session";

type List = components["schemas"]["ShoppingList"];
type Item = components["schemas"]["Item"];
type Answer = components["schemas"]["OwnItems"];
/** What this device did last with each name, and when: the item it added, or null for one it removed. */
type Changes = Map<string, { at: number; item: Item | null }>;
interface Kept { changes: Changes; draft: string } // draft: a name that is typed and not added yet

const shown = new WeakMap<List, Item[]>();
let kept = new WeakMap<Person, Kept>(); // for the person who is signed in: nobody else on this device sees it

/** One line, as the API keeps a name; and the same for every way of typing it (src/store.py clean_name and name_key). */
export const oneLine = (name: string): string => name.trim().replace(/\s+/g, " ");
export const nameKey = (name: string): string => oneLine(name).toLowerCase();

/** The kitchen or the account is emptied: what was just added or typed must not come back into it. */
export const forgetOwn = (): void => { kept = new WeakMap(); };

const has = (items: { food: string }[], key: string): boolean => items.some(({ food }) => nameKey(food) === key);
/** Without those the worked-out list has too: an answer to a change names them all. */
const notListed = (own: Item[], { items }: List): Item[] => own.filter(({ food }) => !has(items, nameKey(food)));

/** A new list may have been read before a change here and arrive after it, so the latest changes are made to it again.
 *  No request travels longer than GIVE_UP_AFTER_MS: after that the new list is right about everything. */
function fresh(data: List, changes: Changes): Item[] {
  const own = data.own ?? [];
  const recent = [...changes].filter(([, { at }]) => Date.now() - at <= GIVE_UP_AFTER_MS);
  const removed = recent.filter(([, { item }]) => item === null).map(([key]) => key);
  const added = recent.flatMap(([key, { item }]) => (item && !has(own, key) ? [item] : []));
  return notListed([...own.filter(({ food }) => !removed.includes(nameKey(food))), ...added], data);
}

/** The answer to a change is the newest word on every item: an earlier change that it contradicts is over. */
function record(changes: Changes, names: string[], own: Item[]): void {
  for (const [key, { item }] of changes) if (has(own, key) !== (item !== null)) changes.delete(key);
  for (const key of names.map(nameKey)) changes.set(key, { at: Date.now(), item: own.find(({ food }) => nameKey(food) === key) ?? null });
}

export function useOwnItems(data: List) {
  const { person } = useSession();
  const { pending, send } = useWrite();
  const [, redraw] = useState(0);
  const latest = useRef(data);
  latest.current = data; // an answer belongs to the list on screen when it comes, not when it was asked for
  if (!kept.has(person)) kept.set(person, { changes: new Map(), draft: "" });
  const mine = kept.get(person)!;
  if (!shown.has(data)) shown.set(data, fresh(data, mine.changes));

  async function change(method: "POST" | "DELETE", body: { food: string } | { foods: string[] }) {
    const outcome = await send<Answer>(method, "/api/shopping/items", body);
    if (outcome?.kind !== "ok") return outcome;
    record(mine.changes, "foods" in body ? body.foods : [body.food], outcome.data.own);
    shown.set(latest.current, notListed(outcome.data.own, latest.current));
    redraw((n) => n + 1);
    return outcome;
  }
  return {
    own: shown.get(data)!,
    kept: mine,
    busy: pending,
    add: (food: string) => change("POST", { food }),
    remove: (foods: string[]) => change("DELETE", { foods }),
  };
}
