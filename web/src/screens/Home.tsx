import { EmptyBlock } from "../components/Blocks";
import { PageHeader } from "../components/PageHeader";
import { t } from "../i18n";

export function Home() {
  return (
    <>
      <PageHeader title={t("title_home")} />
      <EmptyBlock title={t("title_home")} body={t("stub_body")} />
    </>
  );
}
