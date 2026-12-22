// After Delete my account and data: outside the app, because there is no account to show it for.
import { useEffect, useRef } from "react";
import { Fullscreen } from "../components/Fullscreen";
import { t } from "../i18n";

export function Goodbye() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []); // a screen reader hears that it is done
  return (
    <Fullscreen>
      <h1 tabIndex={-1} ref={heading}>{t("goodbye_title")}</h1>
      <p className="lead">{t("goodbye_body")}</p>
      {/* a real page load: nothing of the deleted account stays in the page's memory */}
      <a className="button button--primary" href="/">{t("back_to_sign_in")}</a>
    </Fullscreen>
  );
}
