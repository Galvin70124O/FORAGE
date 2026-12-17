import { useSyncExternalStore } from "react";

export const WIDE_QUERY = "(min-width: 900px)"; // DESIGN.md §4: rail and 1120 px canvas from here

export function useWide(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(WIDE_QUERY);
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia(WIDE_QUERY).matches,
    () => false,
  );
}
