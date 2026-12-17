import { describe, expect, it } from "vitest";
import { fitted, PHOTO_SIDE } from "./billPhoto";

describe("fitted: the size a bill photo is sent at", () => {
  it("brings the long side of a phone photo down to 1800 px and keeps its shape", () => {
    expect(PHOTO_SIDE).toBe(1800);
    expect(fitted(3024, 4032)).toEqual({ width: 1350, height: 1800 });
    expect(fitted(4032, 3024)).toEqual({ width: 1800, height: 1350 });
  });

  it("leaves a photo that is already small as it is", () => {
    expect(fitted(720, 808)).toEqual({ width: 720, height: 808 });
    expect(fitted(1800, 900)).toEqual({ width: 1800, height: 900 });
  });

  it("never gives a side of 0, even for a very thin photo", () => {
    expect(fitted(20000, 3)).toEqual({ width: 1800, height: 1 });
  });
});
