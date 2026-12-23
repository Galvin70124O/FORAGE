// Foods sorted by type, for Pantry and for what Shopping says to skip. A type with two foods or more starts its own shelf;
// types with a single food share the last one, each under its own label. On a laptop two short types stand side by side,
// and so does a type with a single food when it is the only one.
import type { CSSProperties, ReactNode } from "react";
import { categoryLabel } from "../format";
import { useWide } from "../shell/useWide";

const ROW_FOODS = 6; // what a shared row holds: shelf.css (.pair) has as many columns

interface Sortable { food: string; category?: string | null }
export interface Type<T> { name: string; foods: T[] }

/** Each type with the next one after it that still fits in its row, or alone. */
export function rowsOf<T>(types: Type<T>[]): Type<T>[][] {
  const [first, ...rest] = types;
  if (!first) return [];
  const mate = rest.findIndex((type) => first.foods.length + type.foods.length <= ROW_FOODS);
  if (mate < 0) return [[first], ...rowsOf(rest)];
  return [[first, rest[mate]], ...rowsOf(rest.filter((_, i) => i !== mate))];
}

/** How many of the row's columns each of the two takes: half, or four to a type of four. */
const columnsFor = (foods: number, others: number): number => (foods > 3 ? 4 : others > 3 ? 2 : 3);

interface Props<T> { foods: T[]; heading?: "h2" | "h3"; /** Draws one food; `type` only where it stands under its own label. */ item: (food: T, type?: string) => ReactNode }

export function Shelves<T extends Sortable>({ foods, heading: Heading = "h2", item }: Props<T>) {
  const wide = useWide();
  const byName = new Map<string, T[]>();
  for (const food of foods) {
    const name = categoryLabel(food.category);
    byName.set(name, [...(byName.get(name) ?? []), food]);
  }
  const types = [...byName].map(([name, its]) => ({ name, foods: its })).sort((a, b) => a.name.localeCompare(b.name));
  const single = types.filter((type) => type.foods.length === 1);
  const alone = wide && single.length === 1 ? [] : single; // one food alone on the shared shelf would leave a laptop's row empty
  const own = types.filter((type) => !alone.includes(type));

  const shelf = ({ name, foods: its }: Type<T>, columns?: number) => {
    const id = `type-${own.findIndex((type) => type.name === name)}`;
    return (
      <section key={name} aria-labelledby={id} style={columns ? { "--columns": columns } as CSSProperties : undefined}>
        <div className="shelf-head"><Heading id={id}>{name}</Heading></div>
        <ul className="shelf" aria-labelledby={id}>{its.map((food) => item(food))}</ul>
      </section>
    );
  };
  return (
    <div className="shelves">
      {(wide ? rowsOf(own) : own.map((type) => [type])).map(([one, two]) => (two
        ? <div className="pair" key={one.name}>{shelf(one, columnsFor(one.foods.length, two.foods.length))}{shelf(two, columnsFor(two.foods.length, one.foods.length))}</div>
        : shelf(one)))}
      {alone.length > 0 && <ul className="shelf shelf--mixed">{alone.map(({ name, foods: [food] }) => item(food, name))}</ul>}
    </div>
  );
}
