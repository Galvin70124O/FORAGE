// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { categoryLabel, chipFor, isoDate, rupees, shortDate, unitLabel } from "./format";
import { setLang } from "./i18n";

describe("rupees", () => {
  it.each([[340, "₹340"], [126765, "₹1,26,765"], [1000, "₹1,000"], [0, "₹0"], [99999.6, "₹1,00,000"]])("%s reads %s (Indian grouping, whole rupees)", (value, text) => {
    expect(rupees(value)).toBe(text);
  });
});

describe("chipFor (the days-left word and how loud it is: DESIGN.md food card)", () => {
  it.each([
    [null, "chip_no_date", "quiet"], [-2, "chip_expired", "gone"], [-0.5, "chip_expired", "gone"], [0, "chip_today", "gone"],
    [0.9, "chip_today", "gone"], [1, "chip_one_day", "gone"], [1.9, "chip_one_day", "gone"], [2, "chip_days", "soon"],
    [3.2, "chip_days", "soon"], [4, "chip_days", "quiet"], [30, "chip_days", "quiet"],
  ])("%s days left is %s (%s)", (days, key, tone) => {
    expect(chipFor(days)).toEqual({ key, tone, days: days === null ? undefined : Math.floor(days) });
  });
});

describe("dates", () => {
  it("writes the phone's own day, not the UTC one", () => {
    expect(isoDate(new Date(2026, 11, 5, 23, 59))).toBe("2026-12-05");
    expect(isoDate(new Date(2026, 0, 1, 0, 1))).toBe("2026-01-01");
  });
  it("shows a saved day as day and month in the language", () => {
    expect(shortDate("2026-12-15", "en")).toBe("15 Dec");
  });
  it("names a category in the language, or as typed when it has no translation", () => {
    expect(categoryLabel("Dairy")).toBe("Dairy");
    expect(categoryLabel("Frozen pizza")).toBe("Frozen pizza");
    expect(categoryLabel(null)).toBe("Other");
    expect(categoryLabel("  ")).toBe("Other");
  });
  it("names a unit in the language, and leaves kg, L and one typed by hand as they are", async () => {
    const units = ["loaf", "dozen", "kg", "L", "tin", "", null];
    expect(units.map(unitLabel)).toEqual(["loaf", "dozen", "kg", "L", "tin", "", ""]);
    await setLang("hi");
    expect(units.map(unitLabel)).toEqual(["लोफ़", "दर्जन", "kg", "L", "tin", "", ""]);
  });
});
