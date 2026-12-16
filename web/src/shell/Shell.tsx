// The app frame: bottom tab bar on a phone, a left rail from 900 px (DESIGN.md §4 and §6).
import { Ellipsis } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { t } from "../i18n";
import { Link, useRoute } from "../router";
import { useSession } from "../session";
import { MoreSheet } from "./MoreSheet";
import { DESTINATIONS, MORE_PATHS } from "./nav";
import { useWide } from "./useWide";

export function Shell({ children }: { children: ReactNode }) {
  const wide = useWide();
  const route = useRoute();
  const { person } = useSession();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  const closeMore = () => {
    setMoreOpen(false);
    moreButton.current?.focus();
  };
  const moreActive = moreOpen || MORE_PATHS.includes(route);

  const items = DESTINATIONS.map(({ path, label, icon: Icon }) => (
    <Link key={path} to={path} className="nav__item" aria-current={route === path ? "page" : undefined}>
      <Icon size={wide ? 16 : 24} strokeWidth={1.5} aria-hidden="true" />
      <span>{t(label)}</span>
    </Link>
  ));
  const more = (
    <button ref={moreButton} type="button" className="nav__item" aria-haspopup="dialog" aria-expanded={moreOpen}
            aria-current={moreActive && !moreOpen ? "page" : undefined} onClick={() => setMoreOpen(true)}>
      <Ellipsis size={wide ? 16 : 24} strokeWidth={1.5} aria-hidden="true" />
      <span>{t("tab_more")}</span>
    </button>
  );

  return (
    <div className={wide ? "shell shell--wide" : "shell"}>
      <a className="skip-link" href="#main">{t("skip_to_content")}</a>
      {wide && (
        <nav className="rail" aria-label={t("nav_main")}>
          <p className="brand">{t("brand")}</p>
          <div className="rail__items">{items}{more}</div>
          <p className="rail__person">{person.email}</p>
        </nav>
      )}
      <main className="shell__main" id="main" tabIndex={-1}>{children}</main>
      {!wide && <nav className="tabbar" aria-label={t("nav_main")}>{items}{more}</nav>}
      {moreOpen && <MoreSheet onClose={closeMore} />}
    </div>
  );
}
