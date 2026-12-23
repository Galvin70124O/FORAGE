// Shopping: what to buy this week in everyday amounts, and the foods to skip because there is enough of them. On a laptop
// the shelf of what you have stands on the left and the list on the right. The API (GET /api/shopping) works it out.
import { useResource } from "../api/resource";
import type { components } from "../api/schema";
import { Async } from "../components/Async";
import { EmptyBlock, Skeleton } from "../components/Blocks";
import { Columns } from "../components/Columns";
import { PageHeader } from "../components/PageHeader";
import { ShelfItem, checkLink } from "../components/ShelfItem";
import { Shelves } from "../components/Shelves";
import { ShopList } from "../components/ShopList";
import { shareLeft } from "../food/Picture";
import { isoDate } from "../format";
import { t, useLang } from "../i18n";
import { Link } from "../router";
import { useWide } from "../shell/useWide";

type List = components["schemas"]["ShoppingList"];
type Shelf = components["schemas"]["PantryScreen"];

export function Shopping() {
  const lang = useLang();
  const wide = useWide();
  const day = isoDate(new Date());
  const list = useResource<List>(`/api/shopping?today=${day}&lang=${lang}`);
  const pantry = useResource<Shelf>(`/api/pantry?day=${day}&lang=${lang}`); // only for how full each food is
  const levels = pantry.status.state === "ok" ? pantry.status.data.foods : [];

  if (list.status.state !== "ok" || !list.status.data.shown) {
    return (
      <div className="page">
        <PageHeader title={t("title_shopping")} />
        <Async resource={list} skeleton={<Skeleton rows={6} />}>{(data) => <NoListYet empty={data.empty} />}</Async>
      </div>
    );
  }
  const data = list.status.data;
  const buy = (
    <>
      <ShopList data={data} day={day} heading="h1" />
      <p className="hint">{t("list_note")}</p>
      {data.weeks_to_go !== null && <p className="hint">{t("smarter_after", { weeks: data.weeks_to_go, s: data.weeks_to_go === 1 ? "" : "s" })}</p>}
    </>
  );
  const item = ({ food, category }: List["enough"][number], type?: string) => {
    const held = levels.find((one) => one.food === food); // not loaded, or not found: in full colour, nothing guessed
    return <ShelfItem key={food} food={food} category={category} type={type} share={held && shareLeft(held)} amount={held?.expected_text} to={checkLink(food)} />;
  };
  const skip = data.enough.length > 0 && (
    <section aria-labelledby="skip">
      <div className="shelf-head"><h2 id="skip">{t("skip_these")}</h2></div>
      {wide ? <Shelves foods={data.enough} heading="h3" item={item} /> : <ul className="shelf" aria-labelledby="skip">{data.enough.map((food) => item(food))}</ul>}
    </section>
  );
  return <Columns list label={t("title_shopping")} side={buy}>{!wide && buy}{skip}</Columns>;
}

function NoListYet({ empty }: { empty: boolean }) {
  return empty
    ? <EmptyBlock title={t("start_title")} body={t("start_body")} action={<Link className="button button--primary" to="/bought">{t("log_purchase")}</Link>} />
    : <EmptyBlock title={t("list_after_check")} body={t("how_it_works_body")} action={<Link className="button button--primary" to="/pantry">{t("do_pantry_check")}</Link>} />;
}
