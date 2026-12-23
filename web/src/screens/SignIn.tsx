// Sign-in: what the app is for, one button, and a small made-up shelf that shows what it looks like inside.
import { ShelfItem, When } from "../components/ShelfItem";
import { t } from "../i18n";

// Made up, and labelled so on screen. Amounts are in units that read the same in every language.
const SAMPLE: { food: string; share: number; amount: string; daysLeft: number }[] = [
  { food: "Spinach", share: 0.5, amount: "100 g", daysLeft: 0 },
  { food: "Curd", share: 0.6, amount: "200 g", daysLeft: 1 },
  { food: "Milk", share: 0.5, amount: "1 L", daysLeft: 2 },
  { food: "Banana", share: 0.4, amount: "300 g", daysLeft: 3 },
  { food: "Tomato", share: 0.75, amount: "750 g", daysLeft: 4 },
  { food: "Paneer", share: 1, amount: "200 g", daysLeft: 4 },
  { food: "Carrot", share: 0.75, amount: "300 g", daysLeft: 9 },
  { food: "Onion", share: 0.6, amount: "1 kg", daysLeft: 19 },
  { food: "Rice", share: 0.8, amount: "4 kg", daysLeft: 150 },
];

export function SignIn() {
  return (
    <main className="welcome">
      <div className="welcome__words">
        <p className="brand">{t("brand")}</p>
        <h1>{t("signin_promise")}</h1>
        <p className="lead">{t("signin_how")}</p>
        {/* a real navigation, not fetch: Google's pages take over the window and the API sets the cookie on return */}
        <a className="button button--primary" href="/api/auth/login">{t("signin_button")}</a>
        <p className="hint">{t("signin_note")}</p>
      </div>
      <section className="welcome__shelf" aria-labelledby="sample">
        <p className="sample" id="sample">{t("sample_shelf")}</p>
        <div className="foods">
          <ul className="shelf">
            {SAMPLE.map(({ food, share, amount, daysLeft }) => (
              <ShelfItem key={food} food={food} share={share} amount={amount}><When daysLeft={daysLeft} /></ShelfItem>
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}
