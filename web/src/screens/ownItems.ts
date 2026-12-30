// The person's own shopping items (salt, soap), kept in their account. Each change is answered with all of them, which
// stands until the list itself is loaded again. Home, I bought and Shopping each load it their own way, so what was
// answered is kept with the list it changed: putting the list away and back (a food is picked, a tablet is turned) loses
// nothing, and a new list wins by itself.
import { useRef, useState } from "react";
import { GIVE_UP_AFTER_MS } from "../api/resource";
import type { components } from "../api/schema";
import { useWrite } from "../api/useWrite";
import { useSession, type Person } from "../session";
import { nameKey } from "./shoppingMarks";

type List = components["schemas"]["ShoppingList"];
type Item = components["schemas"]["Item"];
type Answer = components["schemas"]["OwnItems"];

const shown = new WeakMap<List, Item[]>();
const removed = new WeakMap<Person, Map<string, number>>(); // when each name went, for the person who is signed in

/** Without those the worked-out list has too: an answer to a change names them all. */
const notListed = (own: Item[], { items }: List): Item[] => own.filter((item) => !items.some(({ food }) => nameKey(food) === nameKey(item.food)));

/** A new list may have been read before a removal and arrive after it. No request travels longer than GIVE_UP_AFTER_MS. */
function fresh(data: List, gone: Map<string, number>): Item[] {
  const now = Date.now();
  return notListed(data.own ?? [], data).filter(({ food }) => now - (gone.get(nameKey(food)) ?? -Infinity) > GIVE_UP_AFTER_MS);
}

export function useOwnItems(data: List) {
  const { person } = useSession();
  const { pending, send } = useWrite();
  const [, redraw] = useState(0);
  const latest = useRef(data);
  latest.current = data; // an answer belongs to the list on screen when it comes, not when it was asked for
  if (!removed.has(person)) removed.set(person, new Map());
  const gone = removed.get(person)!;
  if (!shown.has(data)) shown.set(data, fresh(data, gone));

  async function change(method: "POST" | "DELETE", body: { food: string } | { foods: string[] }) {
    const outcome = await send<Answer>(method, "/api/shopping/items", body);
    if (outcome?.kind !== "ok") return outcome;
    if ("foods" in body) body.foods.forEach((food) => gone.set(nameKey(food), Date.now()));
    outcome.data.own.forEach(({ food }) => gone.delete(nameKey(food)));
    shown.set(latest.current, notListed(outcome.data.own, latest.current));
    redraw((n) => n + 1);
    return outcome;
  }
  return {
    own: shown.get(data)!,
    busy: pending,
    add: (food: string) => change("POST", { food }),
    remove: (foods: string[]) => change("DELETE", { foods }),
  };
}
