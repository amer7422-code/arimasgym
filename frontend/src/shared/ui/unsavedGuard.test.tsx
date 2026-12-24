// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmHost } from "./ConfirmDialog";
import Modal from "./Modal";

let host: HTMLDivElement;
let root: Root;
const onClose = vi.fn();

function Form({ refuses = false }: { refuses?: boolean }) {
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (refuses) setError("تعذر الحفظ");
      }}
    >
      <input defaultValue="" name="name" />
      <input data-unsaved="ignore" name="lookup" />
      <button type="submit">حفظ</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

beforeEach(() => {
  onClose.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const open = async (props: { refuses?: boolean; asks?: boolean } = {}) => {
  await act(async () =>
    root.render(
      <>
        <Modal
          asksBeforeLosing={props.asks}
          closeLabel="إغلاق"
          onClose={onClose}
          title="عضو"
        >
          <Form refuses={props.refuses} />
        </Modal>
        <ConfirmHost isArabic />
      </>,
    ),
  );
};
const type = (name = "name") =>
  act(() => {
    host
      .querySelector(`[name="${name}"]`)
      ?.dispatchEvent(new Event("input", { bubbles: true }));
  });
const send = () =>
  act(async () => {
    host
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
const escape = () =>
  act(async () => {
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
const press = (label: string) =>
  act(async () => {
    [...host.querySelectorAll("button")]
      .find((button) => button.textContent === label)
      ?.click();
  });
const question = () => host.querySelector('[role="alertdialog"]');

describe("closing a window with something typed in it (APPLE-03)", () => {
  it("closes at once when nobody typed, or only looked something up", async () => {
    await open();
    await type("lookup");
    await escape();
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("asks first, keeps the window when the person goes on, and closes when they say so", async () => {
    await open();
    await type();
    await act(async () => {
      (host.querySelector('[aria-label="إغلاق"]') as HTMLButtonElement).click();
    });
    expect(question()?.textContent).toContain("إغلاق دون حفظ؟");
    await press("متابعة التعديل");
    expect(question()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await escape();
    await press("إغلاق دون حفظ");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("answers the question with Escape without closing the window behind it", async () => {
    await open();
    await type();
    await escape();
    expect(question()).not.toBeNull();
    await escape();
    expect(question()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes at once after a save, and asks again after a refused one", async () => {
    await open();
    await type();
    await send();
    await escape();
    expect(onClose).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
    root = createRoot(host);
    onClose.mockClear();
    await open({ refuses: true });
    await type();
    await send();
    await escape();
    expect(question()).not.toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("can be switched off for a window whose rows save themselves", async () => {
    await open({ asks: false });
    await type();
    await escape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
