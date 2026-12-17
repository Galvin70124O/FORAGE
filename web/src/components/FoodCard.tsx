// One food (DESIGN.md §6 food card): name, amount, one days-left pill, the category as a quiet word, an optional note.
import { categoryLabel, chipFor, chipText } from "../format";

interface Props { food: string; amount: string | null; daysLeft: number | null; category: string | null; note?: string | null }

export function FoodCard({ food, amount, daysLeft, category, note }: Props) {
  const chip = chipFor(daysLeft);
  return (
    <li className="food">
      {category && <span className="food__category">{categoryLabel(category)}</span>}
      <p className="food__name">{food}</p>
      {amount && <p className="food__amount">{amount}</p>}
      <span className={`pill pill--${chip.tone}`}>{chipText(chip)}</span>
      {note && <p className="food__note">{note}</p>}
    </li>
  );
}
