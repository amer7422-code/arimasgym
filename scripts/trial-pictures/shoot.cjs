// Opens the listed screens in a real browser, at phone and computer sizes, and keeps their pictures.
const { chromium } = require("@playwright/test");
const { mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const BASE = "http://127.0.0.1:4300";
const OUT = process.env.PICTURES_DIR;
const ids = JSON.parse(readFileSync(process.env.IDS_FILE, "utf8"));
const shots = JSON.parse(readFileSync(join(__dirname, process.env.SHOTS_FILE ?? "shots.json"), "utf8"));
const STAFF = "trial-staff-pass-1";
const WHO = {
  owner: ["+249900000001", "trial-owner-pass-1"],
  manager: ["+249900000002", STAFF],
  sara: ["+249900000003", STAFF],
  omar: ["+249900000004", STAFF],
  coach: ["+249900000005", STAFF],
};
const SIZES = {
  phone: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
  computer: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};
const notes = [...ids.problems.map((p) => `SEED ${p}`)];
const note = (text) => {
  notes.push(text);
  console.log(text);
};

// The button or link a person would press: the exact name first, then one that holds the words.
const press = async (page, text, rowText) => {
  const found = await page.evaluateHandle(
    ([wanted, inRow]) => {
      const words = (el) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
      const seen = (el) => el.getClientRects().length > 0;
      const dialogs = [
        ...document.querySelectorAll('[role="dialog"],[role="alertdialog"]'),
      ].filter(seen);
      let within = dialogs.at(-1) ?? document.querySelector("main") ?? document;
      if (inRow)
        within = [...within.querySelectorAll("tr,li,article,[data-row]")]
          .filter((el) => seen(el) && words(el).includes(inRow))
          .sort((a, b) => words(a).length - words(b).length)[0];
      const all = [
        ...(within?.querySelectorAll('button,a,[role="tab"],summary') ?? []),
      ].filter(seen);
      const name = (el) => el.getAttribute("aria-label") || words(el);
      return (
        all.find((el) => name(el) === wanted) ??
        all.find((el) => name(el).includes(wanted)) ??
        null
      );
    },
    [text, rowText],
  );
  const el = found.asElement();
  if (!el)
    throw new Error(`no button "${text}"${rowText ? ` in ${rowText}` : ""}`);
  await el.click({ timeout: 8000 });
};

const settle = async (page) => {
  await page
    .waitForLoadState("networkidle", { timeout: 10000 })
    .catch(() => {});
  await page
    .waitForFunction(
      () =>
        !document.body.innerText.includes("جارٍ") &&
        !document.querySelector('[aria-busy="true"]'),
      undefined,
      { timeout: 6000 },
    )
    .catch(() => {});
  await page.waitForTimeout(700);
};

// What sticks out of the screen sideways, and buttons too small for a finger.
const measure = (page) =>
  page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const inScroller = (el) => {
      for (let p = el.parentElement; p; p = p.parentElement)
        if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX))
          return true;
      return false;
    };
    const label = (el) =>
      `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40)}"`;
    const out = [];
    const small = [];
    for (const el of document.body.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if ((r.right > width + 1 || r.left < -1) && !inScroller(el))
        out.push(`${label(el)} ${Math.round(r.left)}..${Math.round(r.right)}`);
      if (el.matches("main button, [role=dialog] button") && r.height < 40)
        small.push(
          `${label(el)} ${Math.round(r.width)}x${Math.round(r.height)}`,
        );
    }
    return {
      sideways: document.documentElement.scrollWidth - width,
      tables: [...document.querySelectorAll(".overflow-x-auto")]
        .filter((el) => el.scrollWidth > el.clientWidth)
        .map((el) => `${el.clientWidth}<${el.scrollWidth}`),
      out: out.slice(0, 6),
      small: small.slice(0, 8),
      smallCount: small.length,
      tallest: Math.max(
        document.documentElement.scrollHeight,
        ...[...document.querySelectorAll("main, [role=dialog], main *")]
          .filter((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY))
          .map((el) => el.scrollHeight + 160),
      ),
    };
  });

async function signIn(browser, size, who) {
  const context = await browser.newContext({
    ...SIZES[size],
    locale: "ar",
    timezoneId: "Africa/Khartoum",
    serviceWorkers: "block",
    extraHTTPHeaders: {
      "X-Forwarded-For": `10.8.${size === "phone" ? 1 : 2}.${Object.keys(WHO).indexOf(who) + 1}`,
    },
  });
  await context.addInitScript(() => {
    localStorage.setItem("arimas.locale", "ar");
    window.print = () => {};
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => note(`PAGE ERROR ${size} ${e.message}`));
  page.on("response", (r) => {
    if (r.status() >= 400)
      note(
        `HTTP ${r.status()} ${size} ${r.request().method()} ${new URL(r.url()).pathname}`,
      );
  });
  await page.goto(`${BASE}/admin/`);
  await page.locator('[name="login"]').fill(WHO[who][0]);
  await page.locator('[name="password"]').fill(WHO[who][1]);
  await page.locator('form button[type="submit"]').first().click();
  await settle(page);
  const next = page.getByRole("button", { name: "متابعة إلى النظام" });
  if (await next.count()) {
    await next.first().click();
    await settle(page);
  }
  return { context, page };
}

async function shoot(size) {
  const browser = await chromium.launch();
  const dir = join(OUT, size);
  mkdirSync(dir, { recursive: true });
  const { viewport } = SIZES[size];
  for (const who of Object.keys(WHO).filter((w) => shots.some((s) => s.who === w))) {
    let session;
    try {
      session = await signIn(browser, size, who);
    } catch (e) {
      note(`SIGN-IN FAILED ${size} ${who}: ${e.message.slice(0, 300)}`);
      continue;
    }
    const { context, page } = session;
    for (const shot of shots.filter((s) => s.who === who)) {
      try {
        // A page opened afresh each time, so a window left open never covers the next picture.
        await page.emulateMedia({ media: null });
        await page.unrouteAll({ behavior: "ignoreErrors" });
        await page.evaluate(() => {
          location.hash = "#/";
          for (const key of Object.keys(sessionStorage)) if (key.includes("settings")) sessionStorage.removeItem(key);
        });
        await page.keyboard.press("Escape");
        await settle(page);
        await page.evaluate(
          (h) => {
            location.hash = h;
          },
          shot.hash
            .replace("PTMEMBER", ids.members[7])
            .replace("KEPTFILE", ids.keptFile)
            .replace("CLOSEDFILE", ids.closedFile)
            .replace("TRAINER1", ids.trainer1)
            .replace("TRAINER3", ids.trainer3)
            .replace("TRAINEE", ids.trainee)
            .replace("MEMBER", ids.members[0])
            .replace("OMARFILE", ids.omarProfile)
            .replace("EMPLOYEE", ids.saraProfile),
        );
        await settle(page);
        for (const [kind, a, b, c] of shot.steps) {
          // A field without a name of its own, by the words over it; in the open window when there is one.
          const labelled = () => {
            const open = page.locator('[role="dialog"]');
            return open.count().then((n) => (n ? open.last() : page.locator("main")).getByLabel(a, { exact: false }).and(page.locator("select,input,textarea")).nth(c ?? 0));
          };
          if (kind === "label") await (await labelled()).selectOption(b);
          else if (kind === "type") await (await labelled()).fill(b);
          else if (kind === "choose") await page.locator(`main select[name="${a}"]`).selectOption(b);
          // A field of the window that is open, by its name; a choice by its place in the list.
          else if (kind === "pick") await page.locator(`[name="${a}"]`).last().selectOption({ index: b });
          else if (kind === "fill") await page.locator(`[name="${a}"]`).last().fill(b);
          // The first date field of the page, so many days from today.
          else if (kind === "date") await page.locator(a).first().fill(new Date(Date.now() + b * 86400000).toISOString().slice(0, 10));
          // A tick box of the window that is open, by the words beside it.
          else if (kind === "tick") await page.locator('[role="dialog"]').last().getByLabel(a, { exact: false }).first().check();
          // What would come out of the printer.
          // What the server would say in another state, such as a feature that is off, without changing it for the others.
          else if (kind === "answer")
            await page.route(
              (url) => url.href.includes(a),
              async (route) => {
                const response = await route.fetch();
                await route.fulfill({ response, json: { ...(await response.json()), ...b } });
              },
            );
          else if (kind === "go") await page.evaluate((h) => { location.hash = h; }, a);
          // A ready text by its name.
          else if (kind === "ready") await page.locator("main select").filter({ has: page.locator("option", { hasText: a }) }).last().selectOption({ label: a });
          else if (kind === "paper") await page.emulateMedia({ media: "print" });
          // The package of the sale form, by its name.
          else if (kind === "choosePlan") {
            const list = page.locator("main select").filter({ has: page.locator("option", { hasText: a }) }).first();
            await list.selectOption(await list.locator("option", { hasText: a }).first().getAttribute("value"));
          }
          // The month field of the page, so many months from this one.
          else if (kind === "month") {
            const now = new Date();
            await page.locator('main input[type="month"]').first().fill(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + a, 1)).toISOString().slice(0, 7));
          }
          else if (kind === "bell") await page.locator('button[aria-expanded][aria-label*="الإشعارات"]').first().click();
          else await (kind === "in" ? press(page, b, a) : press(page, a));
          await settle(page);
        }
        if (shot.scrollTo) {
          await page.getByText(shot.scrollTo).last().evaluate((el) => el.scrollIntoView({ block: 'center' }));
          await page.waitForTimeout(300);
        } else {
          await page.evaluate(() => {
            window.scrollTo(0, 0);
          });
          await page.waitForTimeout(150);
        }
      } catch (e) {
        note(`STEP FAILED ${size} ${shot.name}: ${e.message.slice(0, 300)}`);
      }
      try {
        await page.screenshot({ path: join(dir, `${shot.name}.png`) });
        const m = await measure(page);
        note(`MEASURE ${size} ${shot.name} ${JSON.stringify(m)}`);
        await page.setViewportSize({
          width: viewport.width,
          height: Math.min(Math.max(m.tallest, viewport.height), 5000),
        });
        await page.waitForTimeout(350);
        await page.screenshot({
          path: join(dir, `${shot.name}-whole.jpg`),
          type: "jpeg",
          quality: 72,
        });
        await page.setViewportSize(viewport);
      } catch (e) {
        note(`PICTURE FAILED ${size} ${shot.name}: ${e.message.slice(0, 300)}`);
      }
    }
    await context.close();
  }
  await browser.close();
}

Promise.all([shoot("phone"), shoot("computer")]).then(() => {
  writeFileSync(join(OUT, "notes.txt"), `${notes.join("\n")}\n`);
});
