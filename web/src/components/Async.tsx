// Renders a Resource in every state, so no screen can show a blank area while the API wakes.
import { useEffect, useRef, type ReactNode } from "react";
import type { Resource } from "../api/resource";
import { useSession } from "../session";
import { Asleep, ErrorBlock, Offline, Skeleton, WakingUp } from "./Blocks";

interface Props<T> {
  resource: Resource<T>;
  /** The final layout in flat bars; defaults to three bars. */
  skeleton?: ReactNode;
  /** Another part of the page has said the kitchen is waking up, or has loaded: this one keeps its bars. */
  quiet?: boolean;
  children: (data: T) => ReactNode;
}

export function Async<T>({ resource, skeleton, quiet, children }: Props<T>) {
  const { status, retry } = resource;
  const { expire } = useSession();
  const lastGood = useRef<Date | null>(null);
  if (status.state === "ok") lastGood.current = new Date();
  useEffect(() => {
    if (status.state === "signed_out") expire(); // the cookie ran out: back to the sign-in screen
  }, [status.state, expire]);

  switch (status.state) {
    case "ok": return <>{children(status.data)}</>;
    case "loading": return <>{skeleton ?? <Skeleton />}</>;
    case "waking": return quiet ? <>{skeleton ?? <Skeleton />}</> : <WakingUp seconds={status.seconds} />;
    case "asleep": return <Asleep retry={retry} />;
    case "offline": return <Offline retry={retry} />;
    case "error": return <ErrorBlock code={status.code} retry={retry} lastGood={lastGood.current} />;
    case "signed_out": return <Skeleton />;
  }
}
