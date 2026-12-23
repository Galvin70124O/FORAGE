// The app frame: a bottom tab bar on a phone, a bar along the top from 900 px (DESIGN.md §5).
import { Ellipsis } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { todayText } from "../format";
import { t, useLang } from "../i18n";
import { Link, useRoute } from "../router";
import { useSession } from "../session";
import { MoreSheet } from "./MoreSheet";
import { DESTINATIONS, MORE_PATHS } from "./nav";
import { useWide } from "./useWide";

export function Shell({ children }: { children: ReactNode }) {
  const wide = useWide();
  const route = useRoute();
  const lang = useLang();
  const { person } = useSession();
  const [moreAt, setMoreAt] = useState<number | null>(null); // open, and how far from the left its button stands
  const moreButton = useRef<HTMLButtonElement>(null);
  const moreOpen = moreAt !== null;
  const closeMore = () => {
    setMoreAt(null);
    moreButton.current?.focus();
  };

  const items = DESTINATIONS.map(({ path, label, icon: Icon }) => (
    <Link key={path} to={path} className="nav__item" aria-current={route === path ? "page" : undefined}>
      {!wide && <span className="nav__icon"><Icon size={24} strokeWidth={1.75} aria-hidden="true" /></span>}
      <span>{t(label)}</span>
    </Link>
  ));
  const more = (
    <button ref={moreButton} type="button" className="nav__item" aria-haspopup="dialog" aria-expanded={moreOpen}
            aria-current={!moreOpen && MORE_PATHS.includes(route) ? "page" : undefined}
            onClick={(event) => setMoreAt(event.currentTarget.getBoundingClientRect().left)}>
      {!wide && <span className="nav__icon"><Ellipsis size={24} strokeWidth={1.75} aria-hidden="true" /></span>}
      <span>{t("tab_more")}</span>
    </button>
  );

  return (
    <div className={wide ? "shell shell--wide" : "shell"}>
      <a className="skip-link" href="#main">{t("skip_to_content")}</a>
      {wide ? (
        <header className="nav">
          <p className="brand">{t("brand")}</p>
          <nav className="nav__items" aria-label={t("nav_main")}>{items}{more}</nav>
          <p className="nav__person" title={person.email}>{person.email}</p>
        </header>
      ) : (
        <header className="top"><p className="brand">{t("brand")}</p><p>{todayText(lang)}</p></header>
      )}
      <main className="shell__main" id="main" tabIndex={-1}>{children}</main>
      {!wide && <nav className="tabbar" aria-label={t("nav_main")}>{items}{more}</nav>}
      {moreOpen && <MoreSheet onClose={closeMore} left={wide ? moreAt : undefined} />}
    </div>
  );
}
