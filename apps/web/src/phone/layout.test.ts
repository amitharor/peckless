import { describe, expect, it } from "vitest";
import { foldFrom, layoutFor } from "./layout.js";

// Safari 27.1's viewports on iPhone Duo, from WebKit, as width by the
// smallest and largest heights it gives.
const duo = {
  outerUpright: [382, 580, 618],
  outerSideways: [594, 368, 406],
  innerUpright: [669, 867, 902],
  innerSideways: [951, 585, 620],
  twoAppsSideBySide: [385, 571, 609],
} as const;

describe("layout", () => {
  it("puts bars on the side wherever height is scarce, as the Duo does", () => {
    for (const [width, low, high] of [
      duo.outerUpright,
      duo.outerSideways,
      duo.innerSideways,
      duo.twoAppsSideBySide,
    ]) {
      expect(layoutFor(width, low).bars).toBe("side");
      expect(layoutFor(width, high).bars).toBe("side");
    }
    // The outer display as a home screen app, measured in the simulator.
    expect(layoutFor(382, 678).bars).toBe("side");
    // A phone on its side.
    expect(layoutFor(852, 393).bars).toBe("side");
  });

  it("in Safari floats the tabs on the outer display, where Safari owns the side", () => {
    expect(layoutFor(382, 580, false).bars).toBe("float");
    expect(layoutFor(382, 618, false).bars).toBe("float");
    expect(layoutFor(385, 571, false).bars).toBe("float");
    // Sideways and tall screens are the same in Safari as installed.
    expect(layoutFor(594, 368, false).bars).toBe("side");
    expect(layoutFor(951, 585, false).bars).toBe("side");
    expect(layoutFor(669, 867, false).bars).toBe("bottom");
    expect(layoutFor(393, 852, false).bars).toBe("bottom");
  });

  it("keeps bars along the top and bottom on tall screens", () => {
    expect(layoutFor(...([duo.innerUpright[0], duo.innerUpright[1]] as const)).bars).toBe("bottom");
    expect(layoutFor(393, 852).bars).toBe("bottom");
    expect(layoutFor(402, 760).bars).toBe("bottom");
    expect(layoutFor(440, 956).bars).toBe("bottom");
    expect(layoutFor(820, 1180).bars).toBe("bottom");
  });

  it("shows two panes only where each keeps room", () => {
    expect(layoutFor(382, 600).columns).toBe(1);
    expect(layoutFor(594, 368).columns).toBe(1);
    expect(layoutFor(385, 571).columns).toBe(1);
    expect(layoutFor(669, 867).columns).toBe(1);
    expect(layoutFor(951, 585).columns).toBe(2);
    expect(layoutFor(820, 1180).columns).toBe(2);
  });
});

describe("fold", () => {
  const rect = (left: number, top: number, right: number, bottom: number) => ({
    left,
    top,
    right,
    bottom,
  });

  it("finds a hinge between side by side segments", () => {
    expect(foldFrom([rect(0, 0, 320, 867), rect(349, 0, 669, 867)])).toEqual({
      axis: "vertical",
      start: 320,
      end: 349,
    });
  });

  it("finds a hinge between stacked segments", () => {
    expect(foldFrom([rect(0, 0, 951, 280), rect(0, 305, 951, 585)])).toEqual({
      axis: "horizontal",
      start: 280,
      end: 305,
    });
  });

  it("is null for one piece or no API", () => {
    expect(foldFrom(null)).toBeNull();
    expect(foldFrom([rect(0, 0, 669, 867)])).toBeNull();
  });
});
