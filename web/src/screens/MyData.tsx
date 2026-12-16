import { EmptyBlock } from "../components/Blocks";
import { PageHeader } from "../components/PageHeader";
import { t } from "../i18n";

export function MyData() {
  return (
    <>
      <PageHeader title={t("title_data")} />
      <EmptyBlock title={t("title_data")} body={t("stub_body")} />
    </>
  );
}
