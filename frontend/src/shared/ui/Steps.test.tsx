import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FileDrop } from "./FileDrop";
import { PageIcon } from "./PageIcon";
import { Steps } from "./Steps";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let view: HTMLElement;

async function show(node: ReactNode) {
  view = document.createElement("div");
  document.body.appendChild(view);
  root = createRoot(view);
  await act(async () => root?.render(node));
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  view.remove();
});

const states = () =>
  Array.from(view.querySelectorAll("li")).map((step) => step.dataset.state);

describe("APPLE-08 steps", () => {
  it("ticks what is done, marks now, and leaves the rest", async () => {
    await show(
      <Steps current={2} label="خطوات" steps={["ملف", "فحص", "حفظ"]} />,
    );
    expect(states()).toEqual(["done", "now", "next"]);
    expect(view.querySelector('[aria-current="step"]')?.textContent).toContain(
      "فحص",
    );
    expect(view.querySelector("li svg")).not.toBeNull();
  });

  it("ticks every step when the work is over", async () => {
    await show(
      <Steps current={4} label="خطوات" steps={["ملف", "فحص", "حفظ"]} />,
    );
    expect(states()).toEqual(["done", "done", "done"]);
    expect(view.querySelector('[aria-current="step"]')).toBeNull();
  });
});

describe("APPLE-08 a place for a file", () => {
  const file = new File(["name"], "members.csv", { type: "text/csv" });

  function drag(type: string): Event {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: { files: [file] } });
    return event;
  }

  it("lights up under a file and takes it, without letting the browser open it", async () => {
    const onFile = vi.fn();
    await show(
      <FileDrop hint="أو اسحب" onFile={onFile}>
        <button type="button">اختر</button>
      </FileDrop>,
    );
    const area = view.querySelector<HTMLElement>(".file-drop") as HTMLElement;
    await act(async () => {
      area.dispatchEvent(drag("dragover"));
    });
    expect(area.dataset.over).toBe("true");
    const drop = drag("drop");
    await act(async () => {
      area.dispatchEvent(drop);
    });
    expect(drop.defaultPrevented).toBe(true);
    expect(area.dataset.over).toBeUndefined();
    expect(onFile).toHaveBeenCalledWith(file);
  });

  it("takes nothing while work is running", async () => {
    const onFile = vi.fn();
    await show(
      <FileDrop disabled hint="أو اسحب" onFile={onFile}>
        <button type="button">اختر</button>
      </FileDrop>,
    );
    await act(async () => {
      view.querySelector(".file-drop")?.dispatchEvent(drag("drop"));
    });
    expect(onFile).not.toHaveBeenCalled();
  });
});

describe("APPLE-08 the icon before a title", () => {
  it("leaves the title's words alone", async () => {
    await show(
      <h1>
        <PageIcon name="members" />
        الأعضاء
      </h1>,
    );
    expect(view.querySelector("h1")?.textContent).toBe("الأعضاء");
    expect(view.querySelector(".page-icon")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
  });
});
