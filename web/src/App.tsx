import type { ComponentType } from "react";
import { Account } from "./screens/Account";
import { Bought } from "./screens/Bought";
import { Home } from "./screens/Home";
import { MyData } from "./screens/MyData";
import { NotFound } from "./screens/NotFound";
import { Pantry } from "./screens/Pantry";
import { Shopping } from "./screens/Shopping";
import { useLang } from "./i18n";
import { useRoute } from "./router";
import { SessionProvider } from "./session";
import { Shell } from "./shell/Shell";

const SCREENS: Record<string, ComponentType> = {
  "/": Home, "/bought": Bought, "/pantry": Pantry, "/shopping": Shopping, "/data": MyData, "/account": Account,
};

const TWO_COLUMNS = ["/", "/bought", "/pantry", "/shopping"]; // these lay out both sides of a laptop themselves (Columns)

function Screens() {
  const route = useRoute();
  const Screen = SCREENS[route] ?? NotFound;
  return TWO_COLUMNS.includes(route) ? <Screen /> : <div className="page"><Screen /></div>;
}

export default function App() {
  useLang(); // re-render everything below when the language changes
  return (
    <SessionProvider>
      <Shell><Screens /></Shell>
    </SessionProvider>
  );
}
