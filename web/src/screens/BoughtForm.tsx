// How much of one food, what it cost, and Save (BUILD_PLAN 2.6). The API (GET /api/bought/food) says the food's unit,
// everyday amounts and last price; a food it has not seen asks for its type and shelf life, as the Streamlit page does.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useWrite, failureText } from "../api/useWrite";
import { useResource } from "../api/resource";
import type { components } from "../api/schema";
import { Async } from "../components/Async";
import { Skeleton } from "../components/Blocks";
import { Choice } from "../components/Choice";
import { Picture } from "../food/Picture";
import { categoryLabel, indian, isoDate, unitLabel } from "../format";
import { t, useLang } from "../i18n";

type FoodChoice =components["schemas"]["FoodChoice"];

export const UNITS = ["kg", "g", "L", "ml", "piece", "dozen", "loaf", "pack", "bunch", "unit"];
export const CATEGORIES = ["Dairy", "Vegetables", "Fruits", "Grains", "Pulses", "Bakery", "Protein", "Snacks", "Essentials", "Other"];
const ONE_DAY_MS = 86_400_000;
const MAX_AMOUNT = 100_000; // the API's limits, so the browser stops a typo before the request does
const MAX_PRICE = 10_000_000;
const MAX_SHELF_LIFE = 3650;

interface Props { food: string; onDone: (message: string) => void; onChange: () => void }

export function FoodForm({ food, onDone, onChange }: Props) {
  const lang = useLang();
  const choice = useResource<FoodChoice>(`/api/bought/food?name=${encodeURIComponent(food)}&lang=${lang}`);
  return (
    <Async resource={choice} skeleton={<Skeleton rows={5} />}>
      {(data) => <Fields choice={data} onDone={onDone} onChange={onChange} />}
    </Async>
  );
}

function Fields({ choice, onDone, onChange }: { choice: FoodChoice; onDone: Props["onDone"]; onChange: () => void }) {
  const presets = choice.presets;
  const [picked, setPicked] = useState(choice.default_value ?? presets[Math.min(1, presets.length - 1)]?.value ?? 0);
  const [other, setOther] = useState("");
  const [otherUnit, setOtherUnit] = useState(UNITS.includes(choice.unit) ? choice.unit : "unit");
  const [price, setPrice] = useState(choice.last_price === null ? "" : String(choice.last_price));
  const [day, setDay] = useState(isoDate(new Date()));
  const [category, setCategory] = useState(CATEGORIES.includes(choice.category) ? choice.category : "Other");
  const [shelf, setShelf] = useState(String(choice.shelf_life_days));
  const [problem, setProblem] = useState<string | null>(null);
  const { pending, send } = useWrite();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []); // the tile that was tapped may be gone
  const tomorrow = useRef(isoDate(new Date(Date.now() + ONE_DAY_MS))).current;

  async function save(event: FormEvent) {
    event.preventDefault();
    const custom = other.trim() !== "";
    const quantity = custom ? Number(other) : picked;
    if (!(quantity > 0)) return setProblem(t(custom ? "amount_positive" : "choose_amount_first"));
    const paid = Number(price) > 0 ? Number(price) : null;
    const amount = custom ? `${other.trim()} ${unitLabel(otherUnit)}` : presets.find((preset) => preset.value === picked)?.label ?? String(picked);
    const outcome = await send("POST", "/api/purchases", {
      date: day || isoDate(new Date()), food: choice.food, quantity, unit: custom ? otherUnit : choice.unit, total_price: paid,
      ...(choice.known ? {} : { category, shelf_life_days: Math.max(0, Math.round(Number(shelf) || 0)) }),
    });
    if (outcome === null) return; // a save is already on its way
    if (outcome.kind !== "ok") return setProblem(failureText(outcome));
    onDone(t("saved_purchase", { food: choice.food, amount, price: paid ? `, ₹${indian(paid)}` : "" }));
  }

  return (
    <form className="form" onSubmit={save} noValidate>
      <div className="subject">
        <Picture food={choice.food} category={choice.known ? choice.category : category} />
        <div className="subject__words">
          <h2 className="check__food" tabIndex={-1} ref={heading}>{choice.food}</h2>
          <button className="button button--tertiary" type="button" onClick={onChange}>{t("change_food")}</button>
        </div>
      </div>
      <span className="plank" />
      <fieldset>
        <legend className="legend">{t("how_much")}</legend>
        <div className="choices">
          {presets.map(({ label, value }) => (
            <Choice key={label} pressed={other.trim() === "" && picked === value}
                    onClick={() => { setPicked(value); setOther(""); setProblem(null); }}>{label}</Choice>
          ))}
        </div>
      </fieldset>
      <details className="more" open={other !== ""}>
        <summary>{t("other_amount")}</summary>
        <div className="fields">
          <label className="field">{t("amount")}
            <input type="number" inputMode="decimal" min={0} max={MAX_AMOUNT} step="any" value={other}
                   onChange={(event) => { setOther(event.target.value); setProblem(null); }} />
          </label>
          <label className="field">{t("unit")}
            <select value={otherUnit} onChange={(event) => setOtherUnit(event.target.value)}>
              {UNITS.map((unit) => <option key={unit} value={unit}>{unitLabel(unit)}</option>)}
            </select>
          </label>
        </div>
      </details>
      <label className="field">{t("price_paid")}
        <input type="number" inputMode="decimal" min={0} max={MAX_PRICE} step="any" value={price} aria-describedby="price-help"
               onChange={(event) => setPrice(event.target.value)} />
        <span className="hint" id="price-help">{t("price_help")}</span>
      </label>
      <details className="more">
        <summary>{t("another_day")}</summary>
        <div className="fields">
          <label className="field">{t("date")}
            <input type="date" value={day} max={tomorrow} onChange={(event) => setDay(event.target.value)} />
          </label>
        </div>
      </details>
      {!choice.known && (
        <div className="stack">
          <p className="hint">{t("new_food_note")}</p>
          <div className="fields">
            <label className="field">{t("category")}
              <select value={category} onChange={(event) => setCategory(event.target.value)}>
                {CATEGORIES.map((name) => <option key={name} value={name}>{categoryLabel(name)}</option>)}
              </select>
            </label>
            <label className="field">{t("stays_good")}
              <input type="number" inputMode="numeric" min={0} max={MAX_SHELF_LIFE} step={1} value={shelf} onChange={(event) => setShelf(event.target.value)} />
            </label>
          </div>
        </div>
      )}
      {problem && <p className="error" role="alert">{problem}</p>}
      <button className="button button--primary button--wide" type="submit" disabled={pending}>{t("save")}</button>
    </form>
  );
}
