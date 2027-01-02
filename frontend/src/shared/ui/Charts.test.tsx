// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  BarSeries,
  ChangeMark,
  PartsBar,
  scaleTop,
  shareText,
  type ChartBar,
} from "./Charts";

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
const show = (node: ReactNode) => act(() => root.render(node));

const days: ChartBar[] = [
  { key: "a", label: "Sunday", short: "Sun", value: 12 },
  { key: "b", label: "Monday", short: "Mon", value: 35 },
  { key: "c", label: "Tuesday", short: "Tue", value: null },
  { key: "d", label: "Wednesday", short: "Wed", value: 8 },
];

function chart(isArabic: boolean, bars = days) {
  return (
    <BarSeries
      bars={bars}
      hiddenText="Hidden"
      isArabic={isArabic}
      locale="en-GB"
      name="Visits"
      summary="Highest: Monday"
      valueText={(value) => `${value} visits`}
    />
  );
}
const slider = () => host.querySelector('[role="slider"]') as HTMLDivElement;
const press = (key: string) =>
  act(() => {
    slider().dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true }),
    );
  });

describe("charts (APPLE-06)", () => {
  it("names each of a few bars, and only the first, middle and last of many", () => {
    const names = () =>
      [...host.querySelectorAll(".bar-chart-axis span")].map(
        (one) => one.textContent,
      );
    show(chart(false));
    expect(names()).toEqual(["Sun", "Mon", "Tue", "Wed"]);
    const many = Array.from({ length: 9 }, (_, index) => ({
      key: String(index),
      label: `Day ${index + 1}`,
      short: String(index + 1),
      value: index + 1,
    }));
    show(chart(false, many));
    expect(names()).toEqual(["1", "5", "9"]);
  });

  it("ends the scale on a familiar number whose half is whole", () => {
    expect([1, 3, 10, 12, 35, 61, 100, 101, 7300].map(scaleTop)).toEqual([
      2, 4, 10, 20, 40, 80, 100, 200, 8000,
    ]);
  });

  it("opens on the highest bar and says its name and number", () => {
    show(chart(false));
    expect(slider().getAttribute("aria-label")).toBe("Visits");
    expect(slider().getAttribute("aria-valuetext")).toBe("Monday: 35 visits");
    expect(host.querySelector("figcaption")?.textContent).toBe(
      "Highest: Monday",
    );
  });

  it("ends a score at its top, and opens on the newest number when asked", () => {
    show(
      <BarSeries
        bars={[...days, { key: "e", label: "Thursday", short: "Thu", value: null }].map(
          (bar) => ({ ...bar, value: bar.value && bar.value / 10 }),
        )}
        isArabic={false}
        locale="en-GB"
        name="Scores"
        opensOn="newest"
        outOf={5}
        summary="Scores"
        valueText={(value) => `${value} of 5`}
      />,
    );
    expect(slider().getAttribute("aria-valuetext")).toBe("Wednesday: 0.8 of 5");
    expect(
      [...host.querySelectorAll(".bar-chart-line")].map((line) =>
        line.getAttribute("data-label"),
      ),
    ).toEqual(["5", "2.5", "0"]);
  });

  it("opens on the bar it is asked for, unless that one has no number", () => {
    const asked = (key: string | undefined) => (
      <BarSeries
        bars={days}
        isArabic={false}
        key={key ?? "none"}
        locale="en-GB"
        name="Visits"
        opensOnKey={key}
        summary="Visits"
        valueText={(value) => `${value} visits`}
      />
    );
    show(asked(days[0]?.key));
    expect(slider().getAttribute("aria-valuetext")).toBe("Sunday: 12 visits");
    show(asked(days.find((day) => day.value === null)?.key));
    expect(slider().getAttribute("aria-valuetext")).toBe("Monday: 35 visits");
  });

  it("follows the arrow keys in the direction of the language", () => {
    show(chart(false));
    press("ArrowRight");
    expect(slider().getAttribute("aria-valuetext")).toBe("Tuesday: Hidden");
    press("Home");
    expect(slider().getAttribute("aria-valuetext")).toBe("Sunday: 12 visits");
    press("ArrowLeft");
    expect(slider().getAttribute("aria-valuetext")).toBe("Sunday: 12 visits");
    show(chart(true));
    press("ArrowLeft");
    expect(slider().getAttribute("aria-valuetext")).toBe("Monday: 35 visits");
  });

  it("answers a finger anywhere on the plot, from the right in Arabic", () => {
    show(chart(true));
    slider().getBoundingClientRect = () => ({ left: 0, width: 400 }) as DOMRect;
    const touch = (clientX: number) =>
      act(() => {
        slider().dispatchEvent(
          new MouseEvent("pointerdown", { bubbles: true, clientX }),
        );
      });
    touch(390);
    expect(slider().getAttribute("aria-valuetext")).toBe("Sunday: 12 visits");
    touch(5);
    expect(slider().getAttribute("aria-valuetext")).toBe("Wednesday: 8 visits");
  });

  it("draws nothing for one bar or for zeros alone", () => {
    show(chart(false, days.slice(0, 1)));
    expect(host.innerHTML).toBe("");
    show(
      chart(
        false,
        days.map((bar) => ({ ...bar, value: 0 })),
      ),
    );
    expect(host.innerHTML).toBe("");
  });

  it("cuts a bar into parts only when there is more than one", () => {
    show(<PartsBar values={[6, 0, 2]} />);
    const parts = [...host.querySelectorAll(".parts-bar-part")];
    expect(parts.map((part) => part.getAttribute("data-part"))).toEqual([
      "0",
      "2",
    ]);
    expect(host.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
    show(<PartsBar values={[6, 0]} />);
    expect(host.innerHTML).toBe("");
    expect(shareText(6, [6, 2], "en-GB")).toBe("75%");
    expect(shareText(0, [0], "en-GB")).toBeNull();
  });

  it("says up or down in words and colours a fall in refusals as good", () => {
    show(<ChangeMark change={-20} goodWhenUp={false} isArabic text="20%" />);
    expect(host.querySelector(".change-mark")?.getAttribute("data-tone")).toBe(
      "good",
    );
    expect(host.querySelector(".sr-only")?.textContent).toBe("انخفاض");
    show(<ChangeMark change={0} isArabic text="0%" />);
    expect(host.querySelector(".change-mark")).toBeNull();
  });
});
