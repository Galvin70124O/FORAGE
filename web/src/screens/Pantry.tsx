import { EmptyBlock } from "../components/Blocks";
import { PageHeader } from "../components/PageHeader";
import { t } from "../i18n";

export function Pantry() {
  return (
    <>
      <PageHeader title={t("title_pantry")} />
      <EmptyBlock title={t("title_pantry")} body={t("stub_body")} />
    </>
  );
}
