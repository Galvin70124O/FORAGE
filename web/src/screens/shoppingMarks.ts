// Ticks and cleared items for one day, on this device. The list is worked out from the pantry every time, so nothing
// about it is saved on the server; a new day starts a clean list.
import { useCallback, useState } from "react";

export interface Marks { ticked: string[]; cleared: string[] }
const EMPTY: Marks = { ticked: [], cleared: [] };
const key = (day: string) => `forage-shop-${day}`;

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
  const update = useCallback((next: Marks) => {
    setMarks(next);
    try { window.localStorage.setItem(key(day), JSON.stringify(next)); } catch { /* ticks last for this visit only */ }
  }, [day]);
  return {
    marks,
    toggle: (food: string) => update({ ...marks, ticked: marks.ticked.includes(food) ? marks.ticked.filter((f) => f !== food) : [...marks.ticked, food] }),
    clear: (foods: string[]) => update({ ticked: marks.ticked.filter((f) => !foods.includes(f)), cleared: [...new Set([...marks.cleared, ...foods])] }),
  };
}
