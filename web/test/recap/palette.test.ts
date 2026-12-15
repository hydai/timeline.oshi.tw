import { describe, expect, it } from "vitest";
import {
  DEFAULT_PALETTE, PALETTE_ROLES, checkPalette, contrastRatio, hexOf, isPalette, oklchOfHex, paletteFromOverride,
  paletteFromSample, paletteOf, sampleAvatar, statusOf,
} from "@/lib/recap/palette";
import type { AvatarSample, Oklch, Palette } from "@/lib/recap/palette";
import { disc, hex, image, solid } from "../fixtures/images";

// Every expected value below was computed with the colour spike's own functions (the reference extract of the redesign spec,
// §5.1), plus the roles this plan adds to them, and not with the module under test. The images are generated, never a real
// avatar: the repo is public. To compare, L and C are rounded to 3 decimals, h to 1 and the chroma share to 3.

interface Case { name: string; image: Uint8Array; sample: AvatarSample; palette: Palette }

const CASES: Case[] = [
  { name: "solid #6A58E0", image: solid("#6A58E0"),
    sample: { main: { L: 0.554, C: 0.199, h: 283.9 }, second: null, chromaShare: 1, status: "auto" },
    palette: { route: "vivid", base: "#715DEF", onBase: "#FFFFFF", light: "#F0F1FF", soft: "#C3C4FF", line: "#B8B9FF",
      strong: "#4C3EA6", ink: "#271E5F", deep: "#1C1645", accent: "#F3CB7A", bar: "#8883EA", sky: "#1C1645" } },
  { name: "#E04848 left of x 48, #4870E0 right of it", image: image((x) => hex(x < 48 ? "#E04848" : "#4870E0")),
    sample: { main: { L: 0.617, C: 0.189, h: 24.6 }, second: { L: 0.576, C: 0.176, h: 266.2 }, chromaShare: 1, status: "auto" },
    palette: { route: "vivid", base: "#DB2B34", onBase: "#FFFFFF", light: "#FFEEEC", soft: "#FFB5AE", line: "#FBA8A1",
      strong: "#971A21", ink: "#56060C", deep: "#3F0709", accent: "#BCD1FF", bar: "#DF6863", sky: "#191746" } },
  { name: "a skin-coloured disc (#F5D0B5, r 30) on #3B82F6", image: disc("#F5D0B5", "#3B82F6"),
    sample: { main: { L: 0.623, C: 0.188, h: 259.8 }, second: null, chromaShare: 0.447, status: "auto" },
    palette: { route: "vivid", base: "#1A6EF0", onBase: "#FFFFFF", light: "#EBF3FF", soft: "#ACCCFF", line: "#9DC2FF",
      strong: "#114CA9", ink: "#032761", deep: "#041D47", accent: "#FFC393", bar: "#5991ED", sky: "#041D47" } },
  { name: "solid #7E8FB4 (weak)", image: solid("#7E8FB4"),
    sample: { main: { L: 0.65, C: 0.059, h: 265.5 }, second: null, chromaShare: 1, status: "weak" },
    palette: { route: "vivid", base: "#4F70C0", onBase: "#FFFFFF", light: "#EDF3FF", soft: "#B8CBF3", line: "#AFC1E8",
      strong: "#385089", ink: "#1D2A49", deep: "#121E3B", accent: "#FFC489", bar: "#8192B8", sky: "#121E3B" } },
  { name: "solid #808080: no colour, so the pale violet seed", image: solid("#808080"),
    sample: { main: null, second: null, chromaShare: 0, status: "lowChroma" },
    palette: { route: "pastel", base: "#C4C4FF", onBase: "#242142", light: "#F1F1FF", soft: "#C6C6F1", line: "#BCBCE7",
      strong: "#4E4987", ink: "#292648", deep: "#1D1A3A", accent: "#F2CC7A", bar: "#8E8EB6", sky: "#1D1A3A" } },
  { name: "grey with #E04848 in the 6 × 6 corner: its own faint colour, pastel", image: image((x, y) => hex(x < 6 && y < 6 ? "#E04848" : "#808080")),
    sample: { main: { L: 0.617, C: 0.189, h: 24.6 }, second: null, chromaShare: 0.004, status: "lowChroma" },
    palette: { route: "pastel", base: "#FFB5AE", onBase: "#461211", light: "#FFEEEC", soft: "#FFB5AE", line: "#FBA8A1",
      strong: "#971A21", ink: "#56060C", deep: "#3F0709", accent: "#72E9DA", bar: "#DF6863", sky: "#191746" } },
];
const DEFAULT: Palette = { route: "vivid", base: "#D33086", onBase: "#FFFFFF", light: "#FFEDF3", soft: "#FFB0CF", line: "#F4A6C5",
  strong: "#8F1B58", ink: "#51072F", deep: "#3B0722", accent: "#96E7B0", bar: "#D66798", sky: "#191746" };
const BRIGHT: Palette = { route: "bright", base: "#EAC93E", onBase: "#292100", light: "#F8F3DE", soft: "#DFCA7D", line: "#D5C174",
  strong: "#5F4F00", ink: "#352B00", deep: "#271F00", accent: "#B3D4FF", bar: "#AC9000", sky: "#191746" }; // paletteOf({ L: 0.86, C: 0.16, h: 95 }, null)
const PASTEL: Palette = { route: "pastel", base: "#F1B6DC", onBase: "#391A30", light: "#FBEEF6", soft: "#E6BCD7", line: "#DCB2CD",
  strong: "#763A64", ink: "#3F1E35", deep: "#311228", accent: "#AAE39E", bar: "#AC849E", sky: "#1A1B3B" }; // paletteOf({ L: 0.82, C: 0.06, h: 340 }, null)
const OVERRIDE: Palette = { route: "vivid", base: "#0079C4", onBase: "#FFFFFF", light: "#E9F4FF", soft: "#9ED0FF", line: "#8BC7FE",
  strong: "#005389", ink: "#002D4E", deep: "#00213B", accent: "#FFC1A4", bar: "#3198E8", sky: "#00213B" }; // paletteFromOverride("#3BA3F5")
const GREEN: Palette = { route: "bright", base: "#95DC96", onBase: "#052A09", light: "#E7F8E7", soft: "#A1DCA2", line: "#98D299",
  strong: "#235B28", ink: "#003608", deep: "#002804", accent: "#DEC3FF", bar: "#679F69", sky: "#002804" }; // paletteOf({ L: 0.6, C: 0.1, h: 145 }, null)
const EVERY_PALETTE: Palette[] = [...CASES.map((c) => c.palette), DEFAULT, BRIGHT, PASTEL, GREEN, OVERRIDE];

const round = (value: number, places: number): number => Math.round(value * 10 ** places) / 10 ** places;
const rounded = (colour: Oklch | null) => colour && { ...colour, L: round(colour.L, 3), C: round(colour.C, 3), h: round(colour.h, 1) };

it.each(CASES)("samples $name", ({ image: pixels, sample }) => {
  const got = sampleAvatar(pixels);
  expect({ ...got, main: rounded(got.main), second: rounded(got.second), chromaShare: round(got.chromaShare, 3) }).toEqual(sample);
});

it("marks a colour that fills only a small part of the image weak", () => {
  // A 12 × 12 square of #E04848 at the centre of grey: a real colour, but 3.6 % of the weight, which is under 6 %.
  const got = sampleAvatar(image((x, y) => hex(x >= 34 && x < 46 && y >= 34 && y < 46 ? "#E04848" : "#808080")));
  expect({ ...got, main: rounded(got.main), chromaShare: round(got.chromaShare, 3) }).toEqual({
    main: { L: 0.617, C: 0.189, h: 24.6 }, second: null, chromaShare: 0.036, status: "weak",
  });
});

// §5.1 step 7, tried with the numbers themselves, at the edge of each rule. The pixel filter of the sampling drops every pixel with a chroma under 0.045, so
// an image reaches a main colour with a chroma under 0.045 only as the mean of the pixels around a hue, at the edge of its window, and none of the images
// above does: the rule is not reached through them.
describe("the status of a sample", () => {
  const main = (C: number): Oklch => ({ L: 0.6, C, h: 25 });

  it("is lowChroma for a main colour with a chroma under 0.045, and weak from 0.045", () => {
    expect(statusOf(main(0.044), 1)).toBe("lowChroma");
    expect(statusOf(main(0.045), 1)).toBe("weak");
  });

  it("is lowChroma for a chroma share under 0.02, and weak from 0.02, however much chroma the main colour has", () => {
    expect(statusOf(main(0.2), 0.019)).toBe("lowChroma");
    expect(statusOf(main(0.2), 0.02)).toBe("weak");
  });

  it("is lowChroma when there is no main colour, whatever the chroma share is", () => {
    expect(statusOf(null, 1)).toBe("lowChroma");
    expect(statusOf(null, 0)).toBe("lowChroma");
  });

  it("is weak for a chroma under 0.07 or a chroma share under 0.06, and auto for the rest", () => {
    expect(statusOf(main(0.069), 1)).toBe("weak");
    expect(statusOf(main(0.07), 1)).toBe("auto");
    expect(statusOf(main(0.2), 0.059)).toBe("weak");
    expect(statusOf(main(0.2), 0.06)).toBe("auto");
    expect(statusOf(main(0.07), 0.06)).toBe("auto");
  });
});

it("refuses an image that is not 80 × 80 pixels of three bytes", () => {
  expect(() => sampleAvatar(new Uint8Array(80 * 80))).toThrow(RangeError); // one grey byte a pixel
  expect(() => sampleAvatar(new Uint8Array(80 * 80 * 4))).toThrow(RangeError); // with an alpha channel
  expect(() => sampleAvatar(new Uint8Array(0))).toThrow(RangeError);
});

it.each(CASES)("derives the palette of $name", ({ image: pixels, palette }) => {
  expect(paletteFromSample(sampleAvatar(pixels))).toEqual(palette);
});

it("gives no second colour to an avatar with too little colour, even when it has one", () => {
  // Two 6 × 6 patches on grey: both are real colours, and the blue is as heavy as the red, but together they are under 2 % of the weight.
  const sample = sampleAvatar(image((x, y) => hex(x < 6 && y < 6 ? "#E04848" : x >= 74 && y >= 74 ? "#4870E0" : "#808080")));
  expect(sample.status).toBe("lowChroma");
  expect(sample.second).not.toBeNull();
  expect(paletteFromSample(sample)).toEqual(paletteFromSample({ ...sample, second: null }));
});

it("gives a sample with no main colour the pale violet, whatever its status says", () => {
  const noColour = paletteFromSample(sampleAvatar(solid("#808080")));
  expect(paletteFromSample({ main: null, second: null, chromaShare: 1, status: "auto" })).toEqual(noColour);
  expect(paletteFromSample({ main: null, second: null, chromaShare: 1, status: "weak" })).toEqual(noColour);
});

it("derives the default, bright and pastel palettes", () => {
  expect(paletteOf({ L: 0.6, C: 0.2, h: 354 }, null)).toEqual(DEFAULT);
  expect(paletteOf({ L: 0.86, C: 0.16, h: 95 }, null)).toEqual(BRIGHT);
  expect(paletteOf({ L: 0.82, C: 0.06, h: 340 }, null)).toEqual(PASTEL);
  expect(DEFAULT_PALETTE).toEqual(DEFAULT);
});

it("steps the bar down from a colour too light to read on white", () => {
  // The first colour tried for this green is #6AA36C, which has a ratio of 2.97 on white, so the bar steps down once, to 3.12.
  expect(contrastRatio(hexOf({ L: 0.66, C: 0.1, h: 145 }), "#FFFFFF")).toBeLessThan(3);
  expect(paletteOf({ L: 0.6, C: 0.1, h: 145 }, null)).toEqual(GREEN);
  expect(contrastRatio(GREEN.bar, "#FFFFFF")).toBeGreaterThanOrEqual(3);
});

it("gives a warm main colour a blue-violet night sky, and any other its deep", () => {
  const paletteAt = (h: number) => paletteOf({ L: 0.6, C: 0.2, h }, null);
  // Warm is a hue under 120° or from 330°. The sky is L 0.24 and hue 280°, with the chroma of the main colour held to 0.06–0.085.
  for (const h of [0, 24.6, 119.9, 330, 354]) expect(paletteAt(h).sky, `h ${h}`).toBe(hexOf({ L: 0.24, C: 0.085, h: 280 }));
  for (const h of [120, 120.1, 200, 280, 329.9]) expect(paletteAt(h).sky, `h ${h}`).toBe(paletteAt(h).deep);
  expect(paletteOf({ L: 0.6, C: 0.03, h: 24.6 }, null).sky).toBe(hexOf({ L: 0.24, C: 0.06, h: 280 }));
});

it("takes an override as the main colour, with no second colour", () => {
  expect(paletteFromOverride("#3BA3F5")).toEqual(OVERRIDE);
  expect(paletteFromOverride("#3ba3f5")).toEqual(OVERRIDE);
  for (const bad of ["3BA3F5", "#3BA3F", "red", "#3BA3F5FF", "#GGGGGG", " #3BA3F5", "#3BA3F5\n", ""]) {
    expect(() => paletteFromOverride(bad), JSON.stringify(bad)).toThrow(/#RRGGBB/);
  }
});

it("reads a hex as OKLCH, and writes OKLCH as a hex that the screen can show", () => {
  expect(rounded(oklchOfHex("#6A58E0"))).toEqual({ L: 0.554, C: 0.199, h: 283.9 });
  expect(rounded(oklchOfHex("#3BA3F5"))).toEqual({ L: 0.694, C: 0.153, h: 246.6 });
  for (const colour of ["#6A58E0", "#E04848", "#3B82F6", "#F5D0B5", "#7E8FB4", "#808080", "#000000", "#FFFFFF"]) {
    expect(hexOf(oklchOfHex(colour)), colour).toBe(colour);
  }
  // Out of the sRGB gamut, only the chroma is lowered; the result is in upper case.
  expect(hexOf({ L: 0.7, C: 0.5, h: 150 })).toBe("#00BE58");
  expect(hexOf({ L: 0.5, C: 0.4, h: 30 })).toBe("#BB0C00");
  expect(hexOf({ L: 0.95, C: 0.3, h: 270 })).toBe("#E8EEFF");
  expect(hexOf({ L: 0.2, C: 0.3, h: 300 })).toBe("#1F003E");
  expect(hexOf({ L: 0.6, C: 0.1, h: 200 })).toBe("#0D9298");
});

it("passes every check for every palette above", () => {
  for (const palette of EVERY_PALETTE) expect(checkPalette(palette), palette.base).toEqual([]);
});

it("names each failed check with its ratio", () => {
  expect(checkPalette({ ...DEFAULT, ink: DEFAULT.light })).toEqual(expect.arrayContaining([expect.stringMatching(/^ink\/light \d+\.\d\d < 7$/)]));
});

it.each([
  ["onBase/base", 4.5, { onBase: DEFAULT.base }],
  ["ink/light", 7, { ink: DEFAULT.light }],
  ["ink/soft", 4.5, { ink: DEFAULT.soft }],
  ["ink/accent", 4.5, { ink: DEFAULT.accent }],
  ["strong/light", 7, { strong: DEFAULT.light }],
  ["strong/soft", 4.5, { strong: DEFAULT.soft }],
  ["bar/white", 3, { bar: "#FFFFFF" }],
  ["light/deep", 7, { deep: DEFAULT.light }],
  ["soft/deep", 4.5, { soft: DEFAULT.deep }],
  ["soft/#1D1A38", 4.5, { soft: "#1D1A38" }],
] as const)("checks %s for a ratio of at least %f", (pair, minimum, broken) => {
  // A colour set to the one it is checked against has a ratio of exactly 1.
  expect(checkPalette({ ...DEFAULT, ...broken })).toContain(`${pair} 1.00 < ${minimum}`);
});

it("measures contrast the WCAG way", () => {
  expect(contrastRatio("#FFFFFF", "#000000")).toBeCloseTo(21, 5);
  expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
  expect(contrastRatio("#777777", "#FFFFFF")).toBeCloseTo(4.48, 2);
  expect(contrastRatio("#3BA3F5", "#3BA3F5")).toBe(1);
});

it("throws for a colour that is not #RRGGBB, rather than let a ratio it cannot measure pass", () => {
  expect(() => contrastRatio("red", "#FFFFFF")).toThrow(RangeError);
  expect(() => contrastRatio("#FFF", "#FFFFFF")).toThrow(RangeError);
  expect(() => checkPalette({ ...DEFAULT, ink: "red" })).toThrow(RangeError);
});

describe("a palette read back from palettes.json", () => {
  const without = (role: string): Record<string, unknown> => Object.fromEntries(Object.entries(DEFAULT).filter(([key]) => key !== role));

  it("is accepted as it was written", () => {
    for (const palette of EVERY_PALETTE) expect(isPalette(JSON.parse(JSON.stringify(palette))), palette.base).toBe(true);
    expect(isPalette(DEFAULT_PALETTE)).toBe(true);
  });

  it("is refused with a role or the route missing", () => {
    for (const role of [...PALETTE_ROLES, "route"]) expect(isPalette(without(role)), role).toBe(false);
  });

  it("is refused with a role that is not #RRGGBB in upper case", () => {
    for (const role of PALETTE_ROLES) {
      for (const bad of ["#D3308", "#D330866", "D33086", "red", "#GGGGGG", "#d33086", "", 0xd33086, null]) {
        expect(isPalette({ ...DEFAULT, [role]: bad }), `${role} ${String(bad)}`).toBe(false);
      }
    }
  });

  it("is refused with a route that is not one of the three", () => {
    expect(isPalette({ ...DEFAULT, route: "neon" })).toBe(false);
    expect(isPalette({ ...DEFAULT, route: null })).toBe(false);
  });

  it("is refused when it is not an object at all", () => {
    for (const bad of [null, undefined, "palette", 42, true, [], [DEFAULT]]) expect(isPalette(bad), String(bad)).toBe(false);
  });
});
