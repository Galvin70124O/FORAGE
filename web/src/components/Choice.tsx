// One of a few answers to tap. The chosen one gets a tick as well as a colour.
import { Check } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";

type Props = { pressed: boolean } & ButtonHTMLAttributes<HTMLButtonElement>;

export function Choice({ pressed, children, ...rest }: Props) {
  return (
    <button className="choice" type="button" aria-pressed={pressed} {...rest}>
      <Check size={18} strokeWidth={2.5} aria-hidden="true" />{children}
    </button>
  );
}
