import { EmptyBlock } from "../components/Blocks";
import { PageHeader } from "../components/PageHeader";
import { t } from "../i18n";

export function Shopping() {
  return (
    <>
      <PageHeader title={t("title_shopping")} />
      <EmptyBlock title={t("title_shopping")} body={t("stub_body")} />
    </>
  );
}
