// My data's foods: the name, type and shelf life the whole kitchen counts with, by name, each with a Change form.
// They load when the tab is opened, so a file that was just imported shows its foods too.
import { useState, type FormEvent } from "react";
import { useResource } from "../api/resource";
import { failureText, useWrite } from "../api/useWrite";
import { Async } from "../components/Async";
import { Skeleton } from "../components/Blocks";
import { Picture } from "../food/Picture";
import { categoryLabel } from "../format";
import { t, useLang } from "../i18n";
import { CATEGORIES } from "./BoughtForm";
import { changeButtonId, halfTyped, offered, PAGE, useRowEditor } from "./DataRows";

/** A food as GET /api/foods gives it. */
export interface Food { id: number; name: string; category: string | null; unit: string | null; shelf_life_days: number | null }
/** After a save: the name it had and the name it has now. */
type OnSaved = (before: string, after: string) => void;

const MAX_NAME = 120; // the API's limits
const MAX_SHELF_LIFE = 3650;
const clean = (name: string): string => name.trim().replace(/\s+/g, " "); // as the server stores it
const typeOf = (food: Food): string => food.category?.trim() || "Other"; // none is read as "Other" on every screen

/** Only what differs from the food as it was when the form opened. */
function changesTo(food: Food, name: string, category: string, days: string): Partial<Food> {
  const next = days === "" ? null : Number(days);
  return {
    ...(clean(name) !== clean(food.name) && { name: clean(name) }),
    ...(category !== typeOf(food) && { category }),
    ...(next !== food.shelf_life_days && { shelf_life_days: next }),
  };
}

const daysAllowed = (days: number | null): boolean => days !== null && Number.isInteger(days) && days >= 0 && days <= MAX_SHELF_LIFE;

function FoodForm({ food: current, onSaved, onCancel }: { food: Food; onSaved: OnSaved; onCancel: () => void }) {
  const { pending, send } = useWrite();
  const [food] = useState(current); // a list refreshed while the form is open must not make an old value look like a change
  const [name, setName] = useState(food.name);
  const [category, setCategory] = useState(typeOf(food));
  const [days, setDays] = useState(String(food.shelf_life_days ?? ""));
  const [error, setError] = useState<string | null>(null);
  const changes = changesTo(food, name, category, days);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (halfTyped(event.currentTarget)) return;
    if (changes.shelf_life_days !== undefined && !daysAllowed(changes.shelf_life_days)) return setError(t("food_days_range", { max: MAX_SHELF_LIFE }));
    const outcome = await send("PATCH", `/api/foods/${food.id}`, changes);
    if (!outcome) return; // a save is already on its way
    if (outcome.kind === "ok") return onSaved(food.name, changes.name ?? food.name);
    const taken = outcome.kind === "error" && outcome.code === "conflict";
    setError(taken ? t("name_taken", { food: clean(name) }) : failureText(outcome));
  };

  return (
    <form className="form datarow__form" noValidate onSubmit={(event) => void save(event)}>
      <div className="fields">
        <label className="field foods__name">{t("food_name")}
          <input type="text" required maxLength={MAX_NAME} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="field">{t("category")}
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            {offered(CATEGORIES, typeOf(food)).map((type) => <option key={type} value={type}>{categoryLabel(type)}</option>)}
          </select>
        </label>
        <label className="field">{t("stays_good")}
          <input type="number" inputMode="numeric" min={0} max={MAX_SHELF_LIFE} step={1} value={days} onChange={(event) => setDays(event.target.value)} />
        </label>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button className="button button--primary" type="submit" disabled={pending || clean(name) === "" || Object.keys(changes).length === 0}>{t("save")}</button>
        <button className="button button--secondary" type="button" onClick={onCancel}>{t("cancel")}</button>
      </div>
    </form>
  );
}

function FoodList({ foods, onSaved }: { foods: Food[]; onSaved: OnSaved }) {
  const lang = useLang();
  const [shown, setShown] = useState(PAGE);
  const editor = useRowEditor();
  if (foods.length === 0) return <p className="muted">{t("no_entries")}</p>;
  const sorted = [...foods].sort((a, b) => a.name.localeCompare(b.name, lang));
  return (
    <>
      <p className="muted foods__note">{t("foods_note")}</p>
      <ul className="datarows" aria-label={t("foods_tab")}>
        {sorted.filter((food, i) => i < shown || editor.isLast(food.id)).map((food) => (
          <li className="datarow" key={food.id}>
            <Picture food={food.name} category={food.category} />
            <span className="datarow__food">{food.name}</span>
            <span className="datarow__meta">{categoryLabel(food.category)} · {food.shelf_life_days === null ? t("food_days_unknown") : t("food_days", { n: food.shelf_life_days })}</span>
            <span className="datarow__actions">
              <button className="button button--tertiary" type="button" id={changeButtonId(food.id)} aria-label={t("change_food_label", { food: food.name })} onClick={() => editor.toggle(food.id)}>{t("change")}</button>
            </span>
            {editor.isOpen(food.id) && <FoodForm food={food} onCancel={() => editor.close(food.id)} onSaved={(before, after) => { editor.close(food.id); onSaved(before, after); }} />}
          </li>
        ))}
      </ul>
      {sorted.length > shown && <button className="button button--secondary" type="button" onClick={() => setShown(shown + PAGE)}>{t("show_more")}</button>}
    </>
  );
}

export function FoodRows({ onSaved }: { onSaved: OnSaved }) {
  const foods = useResource<Food[]>("/api/foods");
  return (
    <Async resource={foods} skeleton={<Skeleton rows={6} />}>
      {(list) => <FoodList foods={list} onSaved={(before, after) => { foods.refresh(); onSaved(before, after); }} />}
    </Async>
  );
}
