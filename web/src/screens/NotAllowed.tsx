import { Fullscreen } from "../components/Fullscreen";
import { t } from "../i18n";

// The API redirects a refused sign-in to /?signin=<problem> (DECISIONS 24); this screen explains it.
export const SIGN_IN_PROBLEMS = ["not_allowed", "unverified", "failed"] as const;
export type SignInProblem = (typeof SIGN_IN_PROBLEMS)[number];

const WORDS: Record<SignInProblem, { title: "app_not_allowed_title" | "unverified_title" | "failed_title";
  body: "app_not_allowed_body" | "unverified_body" | "failed_body" }> = {
  not_allowed: { title: "app_not_allowed_title", body: "app_not_allowed_body" },
  unverified: { title: "unverified_title", body: "unverified_body" },
  failed: { title: "failed_title", body: "failed_body" },
};

export function NotAllowed({ problem }: { problem: SignInProblem }) {
  return (
    <Fullscreen>
      <h1>{t(WORDS[problem].title)}</h1>
      <p className="lead">{t(WORDS[problem].body)}</p>
      <a className="button button--primary" href="/api/auth/login">{t("another_account")}</a>
    </Fullscreen>
  );
}
