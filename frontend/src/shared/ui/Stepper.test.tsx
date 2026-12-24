// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HourSelect, hourText } from "./HourSelect";
import { Stepper } from "./Stepper";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function Days({ start, disabled }: { start: string; disabled?: boolean }) {
  const [days, setDays] = useState(start);
  return (
    <label>
      <span>أيام</span>
      <Stepper>
        <input
          disabled={disabled}
          max={5}
          min={3}
          onChange={(event) => setDays(event.target.value)}
          type="number"
          value={days}
        />
      </Stepper>
      <output>{days}</output>
    </label>
  );
}

const shown = () => host.querySelector("output")?.textContent;
const button = (step: "less" | "more") =>
  host.querySelector(`[data-step="${step}"]`) as HTMLButtonElement;

describe("the stepper", () => {
  it("changes the screen's own number, one step at a time, inside its limits", () => {
    act(() => root.render(<Days start="4" />));
    act(() => button("more").click());
    expect(shown()).toBe("5");
    expect(button("more").disabled).toBe(true);
    act(() => button("less").click());
    act(() => button("less").click());
    expect(shown()).toBe("3");
    expect(button("less").disabled).toBe(true);
    expect(button("more").disabled).toBe(false);
  });

  it("starts an empty field at its lowest number", () => {
    act(() => root.render(<Days start="" />));
    act(() => button("more").click());
    expect(shown()).toBe("3");
  });

  it("follows a field that is off, and stays out of the field's name and the Tab order", () => {
    act(() => root.render(<Days disabled start="4" />));
    for (const step of ["less", "more"] as const) {
      expect(button(step).disabled).toBe(true);
      expect(button(step).tabIndex).toBe(-1);
      expect(button(step).getAttribute("aria-hidden")).toBe("true");
      expect(button(step).textContent).toBe("");
      expect(button(step).type).toBe("button");
    }
  });
});

describe("the hour picker", () => {
  it("offers the day's 24 hours in the reader's clock and keeps the number as its value", () => {
    act(() =>
      root.render(
        <HourSelect locale="en-GB" onChange={() => undefined} value="21" />,
      ),
    );
    const select = host.querySelector("select") as HTMLSelectElement;
    expect(select.options).toHaveLength(24);
    expect(select.value).toBe("21");
    expect(select.selectedOptions[0]?.textContent).toBe("21:00");
    expect(hourText(9, "ar-EG")).toContain("9:00");
    expect(hourText(9, "ar-EG")).not.toBe(hourText(21, "ar-EG"));
  });
});
