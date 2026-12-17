// The frame for screens that exist before the app does (sign-in, not allowed, the first wait for /api/me).
import type { ReactNode } from "react";
import type { Status } from "../api/resource";
import { t } from "../i18n";
import { Asleep, ErrorBlock, Offline, Skeleton, WakingUp } from "./Blocks";

export function Fullscreen({ children }: { children: ReactNode }) {
  return (
    <main className="fullscreen">
      <div className="fullscreen__panel">
        <p className="brand">{t("brand")}</p>
        {children}
      </div>
    </main>
  );
}

export function FullscreenWaiting({ status, retry }: { status: Status<unknown>; retry: () => void }) {
  switch (status.state) {
    case "waking": return <WakingUp seconds={status.seconds} />;
    case "asleep": return <Asleep retry={retry} />;
    case "offline": return <Offline retry={retry} />;
    case "error": return <ErrorBlock code={status.code} retry={retry} />;
    default: return <Skeleton />;
  }
}
