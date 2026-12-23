import { House, ListChecks, ClipboardCheck, ShoppingBasket, type LucideIcon } from "lucide-react";
import type { Key } from "../i18n";

export interface Destination { path: string; label: Key; icon: LucideIcon }

// The same five destinations on the phone's tab bar and the laptop's top bar; the fifth, More, is a sheet, not a route.
export const DESTINATIONS: Destination[] = [
  { path: "/", label: "tab_home", icon: House },
  { path: "/bought", label: "tab_bought", icon: ShoppingBasket },
  { path: "/pantry", label: "tab_pantry", icon: ClipboardCheck },
  { path: "/shopping", label: "tab_shopping", icon: ListChecks },
];
export const MORE_PATHS = ["/data", "/account"]; // routes that live under More
