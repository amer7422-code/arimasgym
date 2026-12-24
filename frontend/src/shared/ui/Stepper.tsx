import { useRef, type ComponentPropsWithoutRef, type ReactElement } from "react";

// APPLE-07: Apple's stepper: less and more beside a small whole number, for a finger that would rather not open the
// keyboard. It wraps the number field the screen already has, so its name, limits, checks and saving stay as they were.

type NumberField = ReactElement<ComponentPropsWithoutRef<"input">>;

function amount(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function Stepper({ children }: { children: NumberField }) {
  const box = useRef<HTMLSpanElement>(null);
  const { value, min, max, disabled } = children.props;
  const now = amount(value);
  const lowest = amount(min);
  const highest = amount(max);

  function step(more: boolean) {
    const field = box.current?.querySelector("input");
    if (!field) return;
    const before = field.value;
    if (more) field.stepUp();
    else field.stepDown();
    // The browser changes the number without telling the page, so say it as typing would.
    if (field.value !== before)
      field.dispatchEvent(new Event("input", { bubbles: true }));
  }

  // The field itself is already a "spin button": arrow keys and screen readers change it there. The two buttons are for
  // the finger and the pointer, so they stay out of the field's name and out of the Tab order.
  const button = (more: boolean, atEnd: boolean) => (
    <button
      aria-hidden="true"
      className="stepper-button"
      data-step={more ? "more" : "less"}
      disabled={disabled || atEnd}
      onClick={() => step(more)}
      onMouseDown={(event) => event.preventDefault()}
      tabIndex={-1}
      type="button"
    />
  );

  return (
    <span className="stepper" ref={box}>
      {children}
      <span className="stepper-buttons">
        {button(false, now !== null && lowest !== null && now <= lowest)}
        {button(true, now !== null && highest !== null && now >= highest)}
      </span>
    </span>
  );
}
