// The More sheet (DESIGN.md §5): from the bottom on a phone, under its button on a laptop.
import { Database, ExternalLink, LogOut, Moon, Smartphone, Sun, UserRound, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { Link } from "../router";
import { LanguagePicker } from "./LanguagePicker";
import { useSession } from "../session";
import { getTheme, setTheme, type Theme } from "../theme";

export const INSIGHTS_URL = "https://forage-pantry.streamlit.app"; // the Streamlit app that keeps Insights

const FOCUSABLE = 'a[href], button:not([disabled]), summary, select, [tabindex]:not([tabindex="-1"])';

const WIDTH = 360; // .sheet on a laptop (controls.css)
const EDGE = 16;

/** `left` is where its button stands on a laptop; the sheet opens there, as far as the window has room. */
export function MoreSheet({ onClose, left }: { onClose: () => void; left?: number }) {
  const place = left === undefined ? undefined : { left: Math.max(EDGE, Math.min(left, window.innerWidth - WIDTH - EDGE)) };
  const { person, signOut } = useSession();
  const [theme, setThemeState] = useState<Theme>(getTheme);
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    sheet.current?.querySelector<HTMLElement>(".sheet__row")?.focus(); // the first choice, not the close button
  }, []);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") return onClose();
    if (event.key !== "Tab") return;
    const items = [...(sheet.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  };

  const toggleTheme = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    setThemeState(next);
  };

  return (
    <div className="sheet-layer" onKeyDown={onKeyDown}>
      <div className="sheet-backdrop" onClick={onClose} aria-hidden="true" />
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="more-title" ref={sheet} style={place}>
        <div className="sheet__head">
          <h2 id="more-title">{t("more_title")}</h2>
          <button className="icon-button" type="button" onClick={onClose} aria-label={t("more_close")}><X size={20} strokeWidth={1.5} /></button>
        </div>
        <ul className="sheet__list">
          <li><Link className="sheet__row" to="/data" onClick={onClose}><Database size={20} strokeWidth={1.5} />{t("more_my_data")}</Link></li>
          <li><Link className="sheet__row" to="/account" onClick={onClose}><UserRound size={20} strokeWidth={1.5} />{t("title_account")}</Link></li>
          <li>
            <button className="sheet__row" type="button" onClick={toggleTheme}>
              {theme === "dark" ? <Sun size={20} strokeWidth={1.5} /> : <Moon size={20} strokeWidth={1.5} />}
              {theme === "dark" ? t("more_theme_light") : t("more_theme_dark")}
            </button>
          </li>
          <li>
            <a className="sheet__row" href={INSIGHTS_URL} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={20} strokeWidth={1.5} />
              <span>{t("more_insights")}<small>{t("more_insights_note")}</small></span>
            </a>
          </li>
          <li>
            <details className="sheet__details">
              <summary className="sheet__row"><Smartphone size={20} strokeWidth={1.5} />{t("more_install")}</summary>
              <p>{t("more_install_ios")}</p>
              <p>{t("more_install_android")}</p>
            </details>
          </li>
        </ul>
        <LanguagePicker />
        <div className="sheet__foot">
          <p className="hint">{t("app_signed_in_as", { email: person.email })}</p>
          <button className="button button--secondary" type="button" onClick={() => void signOut()}>
            <LogOut size={20} strokeWidth={1.5} />{t("more_sign_out")}
          </button>
          <p className="sheet__legal">
            <a href={`${INSIGHTS_URL}/privacy`} target="_blank" rel="noopener noreferrer">{t("nav_privacy")}</a>
            <a href={`${INSIGHTS_URL}/terms`} target="_blank" rel="noopener noreferrer">{t("nav_terms")}</a>
          </p>
        </div>
      </div>
    </div>
  );
}
