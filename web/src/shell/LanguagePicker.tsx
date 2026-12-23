// English, Hindi or Tamil: applied at once on this device, then saved to the person's account so a new device follows.
import { call } from "../api/outcome";
import { Choice } from "../components/Choice";
import { LANGUAGES, setLang, t, useLang, type Lang } from "../i18n";

export function LanguagePicker() {
  const current = useLang();
  const choose = async (next: Lang) => {
    await setLang(next);
    const saved = await call("PUT", "/api/settings/lang", { lang: next });
    // not retried (a write is never repeated on its own); the words already changed, this device remembers the choice
    if (saved.kind !== "ok") console.warn("Language was not saved to the account", saved);
  };
  return (
    <div className="choices" role="group" aria-label={t("language")}>
      {LANGUAGES.map(({ code, name }) => (
        <Choice key={code} lang={code} pressed={current === code} onClick={() => void choose(code)}>{name}</Choice>
      ))}
    </div>
  );
}
