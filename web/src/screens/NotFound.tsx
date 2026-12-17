import { PageHeader } from "../components/PageHeader";
import { t } from "../i18n";
import { Link } from "../router";

export function NotFound() {
  return (
    <>
      <PageHeader title={t("not_found_title")} lead={t("not_found_body")} />
      <Link className="button button--secondary" to="/">{t("go_home")}</Link>
    </>
  );
}
