// BUILD_PLAN 3.2 and 3.3: a bill photo is shrunk to 1800 px in the browser and read; the person corrects the rows,
// and the chosen rows are saved once each, even after a double tap or a save that failed half way.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { ANA, down, fakeApi, jsonReply, type Handler } from "./api";
import { BOUGHT, DATA_CHECKS } from "./fixtures";

const READING = {
  text: "MILK 2L 120.00\nEGGS X12 84.00\nBREAD 45.00", warnings: [], skipped: ["SAMPLE KIRANA STORE"],
  rows: [{ food: "Milk", quantity: 2, unit: "L", total_price: 120 }, { food: "Eggs", quantity: 12, unit: "piece", total_price: 84 },
         { food: "Bread", quantity: 1, unit: "unit", total_price: 45 }],
};
type Saved = { date: string; food: string; quantity: number; unit: string; total_price: number | null };

/** Width and height from a JPEG's frame header: what the server would decode. */
function jpegSize(bytes: Buffer): { width: number; height: number } {
  let at = 2;
  while (at < bytes.length) {
    const marker = bytes[at + 1];
    if (marker >= 0xc0 && marker <= 0xc3) return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  throw new Error("no frame header");
}

/** A 3000 x 4000 PNG drawn in the page, as a phone photo would be: bigger than the reader needs. */
async function bigPhoto(page: Page): Promise<Buffer> {
  const bytes = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(3000, 4000);
    const draw = canvas.getContext("2d")!;
    draw.fillStyle = "#fff";
    draw.fillRect(0, 0, 3000, 4000);
    draw.fillStyle = "#000";
    draw.font = "120px sans-serif";
    draw.fillText("MILK 2L 120.00", 300, 600);
    return Array.from(new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer()));
  });
  return Buffer.from(bytes);
}

async function signedIn(page: Page, handlers: Record<string, Handler>) {
  await fakeApi(page, { "GET /api/me": jsonReply(ANA), "GET /api/bought": jsonReply(BOUGHT), ...handlers });
  await page.goto("/bought");
  await page.getByRole("button", { name: /^Scan a bill/ }).click();
}

/** On screen and not under the fixed tab bar: the bottom edge of the element is what a finger would touch there. */
const seen = (target: Locator) => target.evaluate((el) => {
  const box = el.getBoundingClientRect();
  return box.bottom <= window.innerHeight && el.contains(document.elementFromPoint(box.left + box.width / 2, box.bottom - 4));
});
const rowGroup = (page: Page, n: number) => page.getByRole("group", { name: `Row ${n}` });

test("a big photo is sent at 1800 px as JPEG, corrected, and the chosen rows show in My data once each", async ({ page }) => {
  const sent: { width: number; height: number; type: string }[] = [];
  const saved: (Saved & { id: number })[] = [];
  await signedIn(page, {
    "POST /api/bills/read": (route) => {
      const photo = Buffer.from(route.request().postDataJSON().image, "base64");
      sent.push({ ...jpegSize(photo), type: photo.subarray(0, 3).toString("hex") });
      return jsonReply(READING)(route);
    },
    "POST /api/purchases": async (route) => {
      await new Promise((done) => setTimeout(done, 150)); // slow enough for a second tap to land mid-save
      saved.push({ ...route.request().postDataJSON(), id: saved.length + 1 });
      return jsonReply({ id: saved.length }, 201)(route);
    },
    "GET /api/purchases": (route) => jsonReply(saved.map((row) => ({ ...row, category: "Dairy", shelf_life_days: 5 })))(route),
    "GET /api/checks": jsonReply(DATA_CHECKS),
  });
  await page.getByLabel("Upload a photo of the bill").setInputFiles({ name: "bill.png", mimeType: "image/png", buffer: await bigPhoto(page) });
  await expect(page.getByRole("img", { name: "The bill photo" })).toBeVisible();
  await page.getByRole("button", { name: "Read the bill" }).click();

  await expect(rowGroup(page, 3)).toBeVisible();
  const rowsHeading = page.getByRole("heading", { name: "Check each row, then save" });
  await expect(rowsHeading).toBeFocused();
  await expect(rowsHeading).toBeInViewport();
  expect(sent).toEqual([{ width: 1350, height: 1800, type: "ffd8ff" }]);
  await expect(page.getByText("Not read: SAMPLE KIRANA STORE")).toBeVisible();
  await rowGroup(page, 1).getByLabel("Amount").fill("3");
  await rowGroup(page, 3).getByLabel("Save this row").uncheck();
  const save = page.getByRole("button", { name: "Save 2 purchases" });
  await save.dblclick();
  await expect(page.getByText("Saved 2 purchases.")).toBeVisible();
  expect(saved.map((row) => [row.food, row.quantity, row.unit, row.total_price])).toEqual([["Milk", 3, "L", 120], ["Eggs", 12, "piece", 84]]);

  await page.getByRole("link", { name: "My data" }).first().click();
  const table = page.getByRole("tabpanel");
  await expect(table.getByText("Milk", { exact: true })).toHaveCount(1);
  await expect(table.getByText("Eggs", { exact: true })).toHaveCount(1);
  await expect(table.getByText("Bread", { exact: true })).toHaveCount(0);
});

test("a save that fails half way saves only the rows still missing when tried again", async ({ page }) => {
  const posted: string[] = [];
  let failNext = false;
  await signedIn(page, {
    "POST /api/bills/parse": jsonReply({ rows: READING.rows, skipped: [] }),
    "POST /api/purchases": (route) => {
      const food = route.request().postDataJSON().food as string;
      if (food === "Eggs" && !failNext) { failNext = true; return jsonReply({ detail: "server_error" }, 500)(route); }
      posted.push(food);
      return jsonReply({ id: posted.length }, 201)(route);
    },
  });
  await page.getByRole("button", { name: "Paste text" }).click();
  await page.getByLabel("Paste a shopping bill").fill(READING.text);
  await page.getByRole("button", { name: "Read the text" }).click();
  await page.getByRole("button", { name: "Save 3 purchases" }).click();
  await expect(page.getByRole("alert")).toContainText("Saved 1 of 3");
  await expect(rowGroup(page, 1)).toContainText("Saved");
  await page.getByRole("button", { name: "Save 2 purchases" }).click();
  await expect(page.getByText("Saved 3 purchases.")).toBeVisible();
  expect(posted).toEqual(["Milk", "Eggs", "Bread"]);
});

for (const mode of ["photo", "text"] as const) {
  test(`once a row is saved, the bill can't be read again over it (${mode}), so nothing is saved twice`, async ({ page }) => {
    const posted: string[] = [];
    let failed = false;
    await signedIn(page, {
      "POST /api/bills/read": jsonReply(READING),
      "POST /api/bills/parse": jsonReply({ rows: READING.rows, skipped: [] }),
      "POST /api/purchases": (route) => {
        const food = route.request().postDataJSON().food as string;
        if (food === "Eggs" && !failed) { failed = true; return jsonReply({ detail: "server_error" }, 500)(route); }
        posted.push(food);
        return jsonReply({ id: posted.length }, 201)(route);
      },
    });
    if (mode === "text") {
      await page.getByRole("button", { name: "Paste text" }).click();
      await page.getByLabel("Paste a shopping bill").fill(READING.text);
    } else {
      await page.getByLabel("Upload a photo of the bill").setInputFiles("../tests/fixtures/bills/plain.jpg");
    }
    const read = page.getByRole("button", { name: mode === "text" ? "Read the text" : "Read the bill", exact: true });
    await read.click();
    await page.getByRole("button", { name: "Save 3 purchases" }).click();
    await expect(page.getByRole("alert")).toContainText("Saved 1 of 3");

    await expect(read).toBeDisabled();
    if (mode === "photo") await expect(page.getByLabel("Upload a photo of the bill")).toBeDisabled();
    await expect(page.getByRole("button", { name: "Read the text again", includeHidden: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Save 2 purchases" }).click();
    await expect(page.getByText("Saved 3 purchases.")).toBeVisible();
    expect(posted).toEqual(["Milk", "Eggs", "Bread"]);
  });
}

test("a row whose reply was lost is sent again under the same name, and until then the bill can't be read again", async ({ page }) => {
  const stored = new Map<string, string>(); // the API saves a name once (tests/test_api_bought.py)
  let lost = false;
  await signedIn(page, {
    "POST /api/bills/parse": jsonReply({ rows: READING.rows, skipped: [] }),
    "POST /api/purchases": (route) => {
      const { key, food } = route.request().postDataJSON() as { key: string; food: string };
      stored.set(key, food);
      if (!lost) { lost = true; return down(route); } // saved, and then the phone lost the connection
      return jsonReply({ id: stored.size }, 201)(route);
    },
  });
  await page.getByRole("button", { name: "Paste text" }).click();
  await page.getByLabel("Paste a shopping bill").fill(READING.text);
  await page.getByRole("button", { name: "Read the text" }).click();
  await page.getByRole("button", { name: "Save 3 purchases" }).click();
  await expect(page.getByRole("alert")).toContainText("Saved 0 of 3");
  await expect(page.getByRole("button", { name: "Read the text" })).toBeDisabled(); // new rows would get new names
  await page.getByRole("button", { name: "Save 3 purchases" }).click();
  await expect(page.getByText("Saved 3 purchases.")).toBeVisible();
  expect([...stored.values()]).toEqual(["Milk", "Eggs", "Bread"]);
});

test("the bill can't be closed in the middle of a save, and closing it after half a save shows what was saved", async ({ page }) => {
  let loads = 0;
  let answerFirst: () => void = () => {};
  const first = new Promise<void>((done) => { answerFirst = done; });
  await signedIn(page, {
    "GET /api/bought": (route) => { loads += 1; return jsonReply(BOUGHT)(route); },
    "POST /api/bills/parse": jsonReply({ rows: READING.rows, skipped: [] }),
    "POST /api/purchases": async (route) => {
      if (route.request().postDataJSON().food === "Eggs") return jsonReply({ detail: "server_error" }, 500)(route);
      await first;
      return jsonReply({ id: 1 }, 201)(route);
    },
  });
  await page.getByRole("button", { name: "Paste text" }).click();
  await page.getByLabel("Paste a shopping bill").fill(READING.text);
  await page.getByRole("button", { name: "Read the text" }).click();
  await page.getByRole("button", { name: "Save 3 purchases" }).click();
  const cancel = page.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeDisabled();
  answerFirst();
  await expect(page.getByRole("alert")).toContainText("Saved 1 of 3");
  const before = loads;
  await cancel.click();
  await expect(page.getByRole("button", { name: /^Scan a bill/ })).toBeVisible();
  await expect.poll(() => loads).toBe(before + 1);
});

test("a change of language keeps the rows, the corrections and the lock on a half-saved bill", async ({ page }) => {
  await signedIn(page, {
    "PUT /api/settings/lang": (route) => route.fulfill({ status: 204 }),
    "POST /api/bills/parse": jsonReply({ rows: READING.rows, skipped: [] }),
    "POST /api/purchases": (route) => (route.request().postDataJSON().food === "Eggs"
      ? jsonReply({ detail: "server_error" }, 500)(route) : jsonReply({ id: 1 }, 201)(route)),
  });
  await page.getByRole("button", { name: "Paste text" }).click();
  await page.getByLabel("Paste a shopping bill").fill(READING.text);
  await page.getByRole("button", { name: "Read the text" }).click();
  await rowGroup(page, 3).getByLabel("Amount").fill("4");
  await page.getByRole("button", { name: "Save 3 purchases" }).click();
  await expect(page.getByRole("alert")).toContainText("Saved 1 of 3");

  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "हिन्दी" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await page.keyboard.press("Escape");
  await expect(page.locator(".bill__row")).toHaveCount(3);
  await expect(page.locator(".bill__row").nth(0).getByRole("checkbox")).toBeDisabled(); // saved, so it is not sent again
  await expect(page.locator(".bill__row").nth(2).locator("input[type=number]").first()).toHaveValue("4");
  await expect(page.locator(".bill__source textarea")).toBeDisabled();
});

test("rows can't be saved while the photo is being prepared for a second reading", async ({ page }) => {
  await page.addInitScript(() => { // the second time the photo is turned into text for the request, it never finishes
    const read = FileReader.prototype.readAsDataURL;
    let times = 0;
    FileReader.prototype.readAsDataURL = function (blob) { if (times++ === 0) read.call(this, blob); };
  });
  await signedIn(page, { "POST /api/bills/read": jsonReply(READING) });
  await page.getByLabel("Upload a photo of the bill").setInputFiles("../tests/fixtures/bills/plain.jpg");
  await page.getByRole("button", { name: "Read the bill" }).click();
  await expect(page.getByRole("button", { name: "Save 3 purchases" })).toBeEnabled();
  await page.getByRole("button", { name: "Read the bill" }).click();
  await expect(page.getByRole("button", { name: "Save 3 purchases" })).toBeDisabled();
});

test("a save that saved nothing leaves the bill free to be read again", async ({ page }) => {
  await signedIn(page, { "POST /api/bills/parse": jsonReply({ rows: READING.rows, skipped: [] }),
                         "POST /api/purchases": jsonReply({ detail: "server_error" }, 500) });
  await page.getByRole("button", { name: "Paste text" }).click();
  await page.getByLabel("Paste a shopping bill").fill(READING.text);
  await page.getByRole("button", { name: "Read the text" }).click();
  await page.getByRole("button", { name: "Save 3 purchases" }).click();
  await expect(page.getByRole("alert")).toContainText("Saved 0 of 3");
  await expect(page.getByRole("button", { name: "Read the text" })).toBeEnabled();
});

test("rows can't be saved while the bill is being read again: the new rows would replace them half way", async ({ page }) => {
  let reads = 0;
  await signedIn(page, { "POST /api/bills/read": (route) => (reads++ === 0 ? jsonReply(READING)(route) : new Promise<void>(() => {})) });
  await page.getByLabel("Upload a photo of the bill").setInputFiles("../tests/fixtures/bills/plain.jpg");
  await page.getByRole("button", { name: "Read the bill" }).click();
  await expect(page.getByRole("button", { name: "Save 3 purchases" })).toBeEnabled();
  await page.getByRole("button", { name: "Read the bill" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Reading the bill" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save 3 purchases" })).toBeDisabled();
  await expect(page.getByLabel("Upload a photo of the bill")).toBeDisabled();
});

// ---- the bill's date ----------------------------------------------------------------------------------------------
const TODAY = "2026-12-15";
const dayField = (page: Page) => page.getByLabel("Date on the bill");
const oldTick = (page: Page) => page.getByRole("checkbox", { name: "Yes, that date is right" });

/** A pasted bill, read on 15 Dec 2026 with this date, and what is posted when its rows are saved. */
async function bill(page: Page, date: string | null | undefined, post?: (n: number) => Handler) {
  const posted: Saved[] = [];
  await page.clock.setFixedTime(new Date(`${TODAY}T10:00:00`));
  await signedIn(page, {
    "POST /api/bills/parse": jsonReply({ rows: READING.rows, skipped: [], date }),
    "POST /api/purchases": (route) => {
      posted.push(route.request().postDataJSON());
      return (post?.(posted.length) ?? jsonReply({ id: posted.length }, 201))(route);
    },
  });
  await page.getByRole("button", { name: "Paste text" }).click();
  await page.getByLabel("Paste a shopping bill").fill(READING.text);
  await page.getByRole("button", { name: "Read the text" }).click();
  await expect(dayField(page)).toBeVisible();
  return posted;
}

test("the date read from the bill is shown and dates every row", async ({ page }) => {
  const posted = await bill(page, "2026-12-12");
  await expect(dayField(page)).toHaveValue("2026-12-12");
  await expect(page.getByText("Read from the bill. Check it before you save.")).toBeVisible();
  await page.getByRole("button", { name: "Save 3 purchases" }).click();
  await expect(page.getByText("Saved 3 purchases.")).toBeVisible();
  expect(posted.map((row) => row.date)).toEqual(["2026-12-12", "2026-12-12", "2026-12-12"]);
});

for (const [what, date] of [["no clear date", null], ["an older API that sends none", undefined]] as const) {
  test(`with ${what} the bill is dated today, and says so`, async ({ page }) => {
    const posted = await bill(page, date);
    await expect(dayField(page)).toHaveValue(TODAY);
    await expect(page.getByText(/^No clear date was found on the bill/)).toBeVisible();
    await page.getByRole("button", { name: "Save 3 purchases" }).click();
    await expect(page.getByText("Saved 3 purchases.")).toBeVisible();
    expect(new Set(posted.map((row) => row.date))).toEqual(new Set([TODAY]));
  });
}

test("a date read from the photo stays when its corrected text, which has none, is read again", async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${TODAY}T10:00:00`));
  await signedIn(page, { "POST /api/bills/read": jsonReply({ ...READING, date: "2026-12-12" }),
                         "POST /api/bills/parse": jsonReply({ rows: READING.rows.slice(0, 2), skipped: [], date: null }) });
  const photo = page.getByLabel("Upload a photo of the bill");
  await photo.setInputFiles("../tests/fixtures/bills/plain.jpg");
  await page.getByRole("button", { name: "Read the bill" }).click();
  await expect(dayField(page)).toHaveValue("2026-12-12");
  await page.getByText("Check the text").first().click();
  await page.getByRole("button", { name: "Read the text again" }).click();
  await expect(page.getByRole("button", { name: "Save 2 purchases" })).toBeVisible();
  await expect(dayField(page)).toHaveValue("2026-12-12");
  await photo.setInputFiles("../tests/fixtures/bills/columns.jpg"); // another bill: nothing of the first one's date is left
  await expect(dayField(page)).toHaveCount(0);
});

test("a future date is refused beside the date, which is brought on screen, and nothing is sent", async ({ page }) => {
  const posted = await bill(page, "2026-12-12");
  await expect(dayField(page)).toHaveAttribute("max", TODAY);
  await dayField(page).fill("2026-12-16");
  const save = page.getByRole("button", { name: "Save 3 purchases" });
  for (let tap = 0; tap < 2; tap++) { // the second tap must answer too, not only the first
    await save.click();
    await expect(page.getByRole("alert")).toHaveText("That day has not come yet.");
    await expect.poll(() => seen(page.getByRole("alert"))).toBe(true);
    await expect(dayField(page)).toBeFocused();
  }
  expect(posted).toEqual([]);
});

test("an old date is saved only after its tick", async ({ page }) => {
  const posted = await bill(page, "2026-09-12");
  await expect(page.getByText(/^12 Sept? is 94 days ago\.$/)).toBeVisible();
  const save = page.getByRole("button", { name: "Save 3 purchases" });
  await save.click();
  await expect(page.getByRole("alert")).toHaveText("Confirm the old date or change it, then save.");
  await expect(oldTick(page)).toBeFocused();
  expect(posted).toEqual([]);
  await page.keyboard.press("Space");
  await expect(oldTick(page)).toBeChecked();
  await save.click();
  await expect(page.getByText("Saved 3 purchases.")).toBeVisible();
  expect(posted.map((row) => row.date)).toEqual(["2026-09-12", "2026-09-12", "2026-09-12"]);
});

for (const [how, answer] of [["is refused by the server", jsonReply({ detail: "server_error" }, 500)], ["loses its reply", down]] as const) {
  test(`when the second row ${how}, the date is locked and all rows end up on one day`, async ({ page }) => {
    const posted = await bill(page, "2026-12-12", (n) => (n === 2 ? answer : jsonReply({ id: n }, 201)));
    await page.getByRole("button", { name: "Save 3 purchases" }).click();
    await expect(page.getByRole("alert")).toContainText("Saved 1 of 3");
    await expect(dayField(page)).toBeDisabled();
    await page.getByRole("button", { name: "Save 2 purchases" }).click();
    await expect(page.getByText("Saved 3 purchases.")).toBeVisible();
    expect(posted.map((row) => [row.food, row.date])).toEqual([
      ["Milk", "2026-12-12"], ["Eggs", "2026-12-12"], ["Eggs", "2026-12-12"], ["Bread", "2026-12-12"]]);
  });
}

test("the date, its tick and its message fit a 320 px phone in every language, with targets of 44 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await bill(page, "2026-09-12");
  for (const lang of ["English", "हिन्दी", "தமிழ்"]) {
    if (lang !== "English") {
      await page.locator("nav").getByRole("button").last().click();
      await page.getByRole("button", { name: lang }).click();
      await page.keyboard.press("Escape");
    }
    await page.locator(".bill .button--wide").click();
    await expect(page.getByRole("alert")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const small = await page.locator(".bill__day input[type=date], .bill__day .bill__keep").evaluateAll(
      (els) => els.filter((el) => el.getBoundingClientRect().height < 43.5).length);
    expect(small).toBe(0);
  }
});

for (const [status, detail, words] of [[429, "busy", "Another bill is being read"], [415, "unsupported_image", "couldn't be opened as a photo"],
                                       [422, "ocr_too_slow", "took too long"], [429, "too_many_reads", "20 bills"]] as const) {
  test(`a refused reading (${detail}) says why and keeps the photo`, async ({ page }) => {
    await signedIn(page, { "POST /api/bills/read": jsonReply({ detail }, status) });
    await page.getByLabel("Upload a photo of the bill").setInputFiles("../tests/fixtures/bills/plain.jpg");
    await page.getByRole("button", { name: "Read the bill" }).click();
    await expect(page.getByRole("alert")).toContainText(words);
    await expect.poll(() => seen(page.getByRole("alert"))).toBe(true);
    await expect(page.getByRole("img", { name: "The bill photo" })).toBeVisible();
  });
}

test("while a photo is read, the wait message is on screen, not below the photo", async ({ page }) => {
  await signedIn(page, { "POST /api/bills/read": () => new Promise<void>(() => {}) });
  await page.getByLabel("Upload a photo of the bill").setInputFiles("../tests/fixtures/bills/plain.jpg");
  await page.getByRole("button", { name: "Read the bill" }).click();
  const waiting = page.getByRole("status").filter({ hasText: "Reading the bill" });
  await expect(waiting).toBeVisible();
  await expect.poll(() => seen(waiting)).toBe(true);
});

test("the review list holds long names at 320 px without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const long = "Aashirvaad Shudh Chakki Whole Wheat Atta Multigrain Family Pack With Extra Fibre";
  await signedIn(page, { "POST /api/bills/parse": jsonReply({ rows: [{ food: long, quantity: 10000, unit: "piece", total_price: 9999999 }],
                                                            skipped: ["x".repeat(200)] }) });
  await page.getByRole("button", { name: "Paste text" }).click();
  await page.getByLabel("Paste a shopping bill").fill("anything");
  await page.getByRole("button", { name: "Read the text" }).click();
  await expect(rowGroup(page, 1).getByLabel("Food")).toHaveValue(long);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
