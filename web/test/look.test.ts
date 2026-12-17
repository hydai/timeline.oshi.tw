import { describe, expect, it } from "vitest";
import { lookVars, NEUTRAL_PALETTE, ownPalette, paletteOf } from "@/app/components/look";
import { paletteVars } from "@/app/components/recap/surfaces";
import { checkPalette, contrastRatio, type Palette } from "@/lib/recap/palette";
import { BRIGHT, PASTEL, VIVID } from "./fixtures/timeline";

// What a page of the timeline is painted with: the palette that a channel the build has no colour for takes, which keeps its cards in the site's own
// colours, and the custom properties of a look, which are a palette's with the two of the type filter's count sticker.

describe("NEUTRAL_PALETTE", () => {
  it("has a neutral palette that passes every check", () => {
    expect(checkPalette(NEUTRAL_PALETTE)).toEqual([]);
  });

  it("writes the house colours of spec §5.2 as the eleven roles", () => {
    expect(NEUTRAL_PALETTE).toEqual({
      route: "vivid", base: "#6B6375", onBase: "#FFFFFF", light: "#F7F5F2", soft: "#E6E1D9", line: "#E6E1D9",
      strong: "#4A4255", ink: "#2A2233", deep: "#1D1A38", accent: "#FBBF24", bar: "#6B6375", sky: "#1D1A38",
    });
  });
});

describe("lookVars", () => {
  const vars = (palette: Palette) => lookVars(palette) as Record<string, string>;

  it("gives a vivid VTuber's count sticker their base, and the others their strong", () => {
    expect(vars(VIVID)["--tl-count-bg"]).toBe(VIVID.base);
    expect(vars(VIVID)["--tl-count-fg"]).toBe(VIVID.onBase);
    for (const palette of [BRIGHT, PASTEL]) {
      expect(vars(palette)["--tl-count-bg"]).toBe(palette.strong);
      expect(vars(palette)["--tl-count-fg"]).toBe("#FFFFFF");
    }
    for (const palette of [VIVID, BRIGHT, PASTEL]) expect(vars(palette)["--recap-base"]).toBe(palette.base);
  });

  it("reads at 4.5:1 or more on the count sticker of every route", () => {
    for (const palette of [VIVID, BRIGHT, PASTEL]) {
      expect(contrastRatio(vars(palette)["--tl-count-fg"]!, vars(palette)["--tl-count-bg"]!)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("is the palette's variables as paletteVars writes them, and the two of the count sticker besides", () => {
    for (const palette of [VIVID, BRIGHT, PASTEL]) {
      expect(lookVars(palette)).toMatchObject(paletteVars(palette));
      expect(Object.keys(lookVars(palette)).sort()).toEqual([...Object.keys(paletteVars(palette)), "--tl-count-bg", "--tl-count-fg"].sort());
    }
  });
});

describe("ownPalette", () => {
  const listed = { c01: BRIGHT };

  it("gives the palette the build lists for the VTuber, and null for none, for no VTuber and for a property that every object has", () => {
    expect(ownPalette(listed, "c01")).toBe(BRIGHT);
    for (const id of ["c02", null, "constructor", "toString"]) expect(ownPalette(listed, id), String(id)).toBeNull();
  });
});

describe("paletteOf", () => {
  const listed = { c01: BRIGHT, c02: PASTEL };

  it("gives a channel its own palette when the build listed one", () => {
    expect(paletteOf(listed, "c01")).toBe(BRIGHT);
    expect(paletteOf(listed, "c02")).toBe(PASTEL);
  });

  it("gives a channel no palette the neutral one", () => {
    expect(paletteOf(listed, "c03")).toBe(NEUTRAL_PALETTE);
    expect(paletteOf({}, "c01")).toBe(NEUTRAL_PALETTE);
  });

  it("never takes something that every object has for the palette of a channel", () => {
    for (const name of ["constructor", "toString", "hasOwnProperty", "__proto__"]) expect(paletteOf(listed, name)).toBe(NEUTRAL_PALETTE);
  });
});
