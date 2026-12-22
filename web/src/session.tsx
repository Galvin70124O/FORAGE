// Who is signed in. /api/me decides what the whole app shows: the sign-in screen, the not-allowed screen or the app.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { call } from "./api/outcome";
import { useResource } from "./api/resource";
import { Fullscreen, FullscreenWaiting } from "./components/Fullscreen";
import { Goodbye } from "./screens/Goodbye";
import { NotAllowed, SIGN_IN_PROBLEMS, type SignInProblem } from "./screens/NotAllowed";
import { hasChosenLang, setLang, type Lang } from "./i18n";
import { SignIn } from "./screens/SignIn";

export interface Person { email: string; name: string | null }
interface SessionValue { person: Person; signOut: () => Promise<void>; expire: () => void; accountDeleted: () => void }

const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession outside the SessionProvider");
  return value;
}

function problemFromUrl(): SignInProblem | null {
  const asked = new URLSearchParams(window.location.search).get("signin");
  return SIGN_IN_PROBLEMS.find((problem) => problem === asked) ?? null;
}

/** A device that has no language yet takes the one saved on the account (set on another device or in the old app). */
function AdoptSavedLanguage() {
  const { status } = useResource<{ lang: Lang }>("/api/settings");
  useEffect(() => {
    if (status.state === "ok") void setLang(status.data.lang);
  }, [status]);
  return null;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const me = useResource<Person>("/api/me");
  const [expired, setExpired] = useState(false);
  const expire = useCallback(() => setExpired(true), []);
  const [gone, setGone] = useState(false);
  const accountDeleted = useCallback(() => setGone(true), []);
  const signOut = useCallback(async () => {
    await call("POST", "/api/auth/logout");
    setExpired(true);
  }, []);

  if (gone) return <Goodbye />;
  const status = me.status;
  if (status.state === "signed_out" || expired) {
    const problem = problemFromUrl();
    return problem && !expired ? <NotAllowed problem={problem} /> : <SignIn />;
  }
  if (status.state === "ok") {
    return (
      <SessionContext.Provider value={{ person: status.data, signOut, expire, accountDeleted }}>
        {!hasChosenLang() && <AdoptSavedLanguage />}
        {children}
      </SessionContext.Provider>
    );
  }
  return (
    <Fullscreen>
      <FullscreenWaiting status={status} retry={me.retry} />
    </Fullscreen>
  );
}
