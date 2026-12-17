import { Fullscreen } from "../components/Fullscreen";
import { t } from "../i18n";

export function SignIn() {
  return (
    <Fullscreen>
      <h1>{t("signin_title")}</h1>
      <p className="lead">{t("signin_body")}</p>
      {/* a real navigation, not fetch: Google's pages take over the window and the API sets the cookie on return */}
      <a className="button button--primary" href="/api/auth/login">{t("signin_button")}</a>
      <p className="hint">{t("signin_note")}</p>
    </Fullscreen>
  );
}
