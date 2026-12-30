// Ticks and cleared items for one day, on this device. The list is worked out from the pantry every time, so nothing
// about it is saved on the server; a new day starts a clean list. A person's own items are in their account
// (ownItems.ts): only their ticks are here, and they are never "cleared", they are removed.
import { useCallback, useRef, useState } from "react";

/** One line, as the API keeps a name; and the same for every way of typing it (src/store.py clean_name and name_key). */
export const oneLine = (name: string): string => name.trim().replace(/\s+/g, " ");
export const nameKey = (name: string): string => oneLine(name).toLowerCase();

export interface Marks { ticked: string[]; cleared: string[] }
const EMPTY: Marks = { ticked: [], cleared: [] };
const PREFIX = "forage-shop-";
const key = (day: string) => PREFIX + day;

/** Every day's ticks on this device: they name foods, so they go when the kitchen or the account does. */
export function forgetMarks(): void {
  try {
    Object.keys(window.localStorage).filter((name) => name.startsWith(PREFIX)).forEach((name) => window.localStorage.removeItem(name));
  } catch { /* storage blocked: nothing was kept */ }
}

function load(day: string): Marks {
  try {
    const raw = JSON.parse(window.localStorage.getItem(key(day)) ?? "null") as Partial<Marks> | null;
    return { ticked: Array.isArray(raw?.ticked) ? raw.ticked : [], cleared: Array.isArray(raw?.cleared) ? raw.cleared : [] };
  } catch {
    return EMPTY; // unreadable or storage blocked: an empty list of ticks is the safe answer
  }
}

export function useMarks(day: string) {
  const [marks, setMarks] = useState<Marks>(() => load(day));
  const latest = useRef(marks); // an own item's marks go after its request: ticks made while it travelled must stay
  const update = useCallback((change: (now: Marks) => Marks) => {
    const next = latest.current = change(latest.current);
    setMarks(next);
    try { window.localStorage.setItem(key(day), JSON.stringify(next)); } catch { /* ticks last for this visit only */ }
  }, [day]);
  return {
    marks,
    toggle: (food: string) => update(({ ticked, cleared }) => ({ cleared, ticked: ticked.includes(food) ? ticked.filter((f) => f !== food) : [...ticked, food] })),
    clear: (foods: string[]) => update(({ ticked, cleared }) => ({ ticked: ticked.filter((f) => !foods.includes(f)), cleared: [...new Set([...cleared, ...foods])] })),
    /** As if these had never been ticked or cleared today, however their names were typed. */
    forget: (foods: string[]) => update(({ ticked, cleared }) => {
      const names = foods.map(nameKey);
      const others = (marked: string[]) => marked.filter((food) => !names.includes(nameKey(food)));
      return { ticked: others(ticked), cleared: others(cleared) };
    }),
  };
}
