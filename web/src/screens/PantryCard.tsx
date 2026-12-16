// One food's pantry check (BUILD_PLAN 2.7): what was thrown away, four level buttons that save at once, and exact amounts.
import { useRef, useState } from "react";
import { failureText, useWrite } from "../api/useWrite";
import type { components } from "../api/schema";
import { t } from "../i18n";

type Food = components["schemas"]["PantryFood"];

export const LEVELS = ["full", "half", "almost_empty", "finished"] as const;
export const WASTES = ["nothing", "a_little", "about_half"] as const;
const SETTLE_MS = 400; // a new card ignores taps this long: a double tap on "Full" must not also answer the next food
const MAX_AMOUNT = 100_000;

interface Props { food: Food; day: string; onSaved: (leftText: string) => void }

export function PantryCard({ food, day, onSaved }: Props) {
  const [waste, setWaste] = useState<(typeof WASTES)[number]>("nothing");
  const [left, setLeft] = useState(String(food.expected));
  const [thrown, setThrown] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const shownAt = useRef(Date.now());
  const { pending, send } = useWrite();
  const unit = food.unit && food.unit !== "unit" ? food.unit : "";

  async function save(fields: Record<string, unknown>) {
    const outcome = await send<{ left_text: string }>("POST", "/api/pantry/check", { date: day, food: food.food, ...fields });
    if (outcome === null) return; // a save is already on its way
    if (outcome.kind === "ok") return onSaved(outcome.data.left_text);
    const tooMuch = outcome.kind === "error" && outcome.code === "too_much";
    setProblem(tooMuch ? t("too_much", { food: food.food, left: `${left} ${unit}`.trim(), wasted: `${thrown || 0} ${unit}`.trim(), available: food.full_text }) : failureText(outcome));
  }
  const tapLevel = (level: string) => {
    if (Date.now() - shownAt.current >= SETTLE_MS) void save({ level, waste }); // see SETTLE_MS
  };
  const saveExact = () => {
    const wasted = Number(thrown || 0), remaining = Number(left);
    if (!(remaining >= 0) || !(wasted >= 0)) return setProblem(t("not_negative"));
    void save({ left: remaining, wasted });
  };

  return (
    <div className="form">
      <h2>{food.food}</h2>
      <p className="hint">{t("full_is", { amount: food.full_text })}</p>
      <fieldset className="pills">
        <legend>{t("thrown_q")}</legend>
        {WASTES.map((name) => (
          <button key={name} className="choice" type="button" aria-pressed={waste === name} onClick={() => setWaste(name)}>{t(`waste_${name}`)}</button>
        ))}
      </fieldset>
      <fieldset className="levels">
        <legend>{t("how_much_left")}</legend>
        {LEVELS.map((level) => (
          <button key={level} className="choice" type="button" disabled={pending} onClick={() => tapLevel(level)}>{t(`level_${level}`)}</button>
        ))}
      </fieldset>
      <details className="more">
        <summary>{t("exact_amount")}</summary>
        <div className="fields">
          <label className="field">{t("left_now", { unit })}
            <input type="number" inputMode="decimal" min={0} max={MAX_AMOUNT} step="any" value={left} onChange={(event) => setLeft(event.target.value)} />
          </label>
          <label className="field">{t("thrown_away", { unit })}
            <input type="number" inputMode="decimal" min={0} max={MAX_AMOUNT} step="any" value={thrown} onChange={(event) => setThrown(event.target.value)} />
          </label>
        </div>
        <button className="button button--primary" type="button" disabled={pending} onClick={saveExact}>{t("save_check")}</button>
      </details>
      {problem && <p className="error" role="alert">{problem}</p>}
    </div>
  );
}
