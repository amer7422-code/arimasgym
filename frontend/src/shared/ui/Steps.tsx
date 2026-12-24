import { Check } from "lucide-react";

export type StepsProps = {
  /** What the steps lead to, for a screen reader. */
  label: string;
  steps: string[];
  /** The step being worked on, from 1. One more than the number of steps means that all of them are done. */
  current: number;
};

/** APPLE-08: work that takes more than one step shows where it stands: a tick on what is done, a filled circle on now. */
export function Steps({ label, steps, current }: StepsProps) {
  return (
    <ol aria-label={label} className="kit-steps">
      {steps.map((step, index) => {
        const number = index + 1;
        const state =
          number < current ? "done" : number === current ? "now" : "next";
        return (
          <li
            aria-current={state === "now" ? "step" : undefined}
            className="kit-step"
            data-state={state}
            key={step}
          >
            <span aria-hidden="true" className="kit-step-mark">
              {state === "done" ? <Check className="h-4 w-4" /> : number}
            </span>
            <span className="kit-step-label">{step}</span>
          </li>
        );
      })}
    </ol>
  );
}

export default Steps;
