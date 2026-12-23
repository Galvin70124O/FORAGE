// One food in hand: set its level (or type the exact amount), say what was thrown away, then Save. Nothing is saved before
// that, and Save stays off until something says how much is left.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { failureText, useWrite } from "../api/useWrite";
import { Choice } from "../components/Choice";
import type { PantryFood } from "../components/ShelfItem";
import { LevelGauge, type Level } from "../food/LevelGauge";
import { unitLabel } from "../format";
import { t } from "../i18n";

export const WASTES = ["nothing", "a_little", "about_half"] as const;
const MAX_AMOUNT = 100_000; // the API's limit, so the browser stops a typo before the request does

interface Props {
  food: PantryFood;
  day: string;
  onSaved: (leftText: string) => void;
  onStop: () => void;
  /** Checking everything: which one this is, and how to go past it. */
  queue: { at: number; of: number; onSkip: () => void } | null;
}

export function PantryCheck({ food, day, onSaved, onStop, queue }: Props) {
  const [level, setLevel] = useState<Level | null>(null);
  const [waste, setWaste] = useState<(typeof WASTES)[number]>("nothing");
  const [left, setLeft] = useState(""); // the exact amounts: typing here puts the level aside, and the other way round
  const [thrown, setThrown] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const { pending, send } = useWrite();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []); // the keyboard and screen reader follow to each food

  const unit = food.unit === "unit" ? "" : unitLabel(food.unit);
  const exact = left.trim() !== "";
  const ready = level !== null || exact;
  const pickLevel = (next: Level) => { setLevel(next); setLeft(""); setThrown(""); setProblem(null); };
  const pickWaste = (next: (typeof WASTES)[number]) => { setWaste(next); setLeft(""); setThrown(""); setProblem(null); };
  const type = (set: (value: string) => void) => (event: { target: { value: string } }) => { set(event.target.value); setLevel(null); setWaste("nothing"); setProblem(null); };

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!ready) return; // Enter in a field
    const remaining = Number(left), wasted = Number(thrown || 0);
    if (exact && (!(remaining >= 0) || !(wasted >= 0))) return setProblem(t("not_negative"));
    const outcome = await send<{ left_text: string }>("POST", "/api/pantry/check",
      { date: day, food: food.food, ...(exact ? { left: remaining, wasted } : { level, waste }) });
    if (outcome === null) return; // a save is already on its way
    if (outcome.kind === "ok") return onSaved(outcome.data.left_text);
    const tooMuch = outcome.kind === "error" && outcome.code === "too_much";
    setProblem(tooMuch ? t("too_much", { food: food.food, left: `${left} ${unit}`.trim(), wasted: `${thrown || 0} ${unit}`.trim(), available: food.full_text }) : failureText(outcome));
  }

  return (
    <form className="form" onSubmit={save} noValidate>
      {queue && (
        <div className="progress">
          <progress className="state__progress" max={queue.of} value={queue.at} aria-hidden="true" />
          <p className="muted num">{t("progress", { i: queue.at + 1, n: queue.of })}</p>
        </div>
      )}
      <div>
        <h2 className="check__food" tabIndex={-1} ref={heading}>{food.food}</h2>
        <p>{t("full_means", { amount: food.full_text })} {t("should_be", { amount: food.expected_text })}</p>
      </div>
      <div>
        <LevelGauge food={food.food} category={food.category} level={level} onPick={pickLevel}
                    expected={food.available > 0 ? Math.min(Math.max(food.expected / food.available, 0), 1) : 0} />
        <span className="plank" />
        <div className="result" aria-live="polite">
          {ready
            ? <><b>{level ? t(`level_${level}`) : `${left} ${unit}`}</b><span className="muted">{t("not_saved")}</span></>
            : <span className="muted">{t("drag_level")}</span>}
        </div>
      </div>
      <fieldset>
        <legend className="legend">{t("thrown_q")}</legend>
        <div className="choices">
          {WASTES.map((name) => <Choice key={name} pressed={waste === name && thrown === ""} onClick={() => pickWaste(name)}>{t(`waste_${name}`)}</Choice>)}
        </div>
      </fieldset>
      <details className="more">
        <summary>{t("exact_amount")}</summary>
        <div className="fields">
          <label className="field">{t("left_now", { unit }).replace(" ()", "")}
            <input type="number" inputMode="decimal" min={0} max={MAX_AMOUNT} step="any" value={left} onChange={type(setLeft)} />
          </label>
          <label className="field">{t("thrown_away", { unit }).replace(" ()", "")}
            <input type="number" inputMode="decimal" min={0} max={MAX_AMOUNT} step="any" value={thrown} onChange={type(setThrown)} />
          </label>
        </div>
      </details>
      {problem && <p className="error" role="alert">{problem}</p>}
      <div className="actions">
        <button className="button button--primary" type="submit" disabled={!ready || pending}>{t(queue ? "save_next" : "save_check")}</button>
        {queue && <button className="button button--secondary" type="button" onClick={queue.onSkip}>{t("skip_food")}</button>}
        <button className="button button--secondary" type="button" onClick={onStop}>{t(queue ? "stop_checking" : "change_food")}</button>
      </div>
    </form>
  );
}
