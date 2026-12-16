import { EmptyBlock } from "../components/Blocks";
import { PageHeader } from "../components/PageHeader";
import { t } from "../i18n";

export function Bought() {
  return (
    <>
      <PageHeader title={t("title_bought")} />
      <EmptyBlock title={t("title_bought")} body={t("stub_body")} />
    </>
  );
}
