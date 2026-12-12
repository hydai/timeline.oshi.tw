import { describe, expect, it } from "vitest";
import * as surfaceModule from "@/app/components/recap/surfaces";
import { SURFACE_OF, paletteVars, surfaceOf, type Surface } from "@/app/components/recap/surfaces";
import { DEFAULT_PALETTE, PALETTE_ROLES, checkPalette, contrastRatio, paletteOf, type Palette } from "@/lib/recap/palette";
import type { DeckCardId } from "@/lib/recap/views/context";
import { cardViews, type CardView } from "@/lib/recap/views/labels";
import { monthDocument, recapContext, yearDebutDocument, yearDocument, yearEdgeDocument } from "../fixtures/recap";
import { GLOBALS_CSS, allDeclarationsOf, commaList, customPropertiesOf, propertyOf, selectorsContaining } from "./css";

// The frame of the recap deck (spec §6): which surface each card is painted on, and how the palette reaches the page as CSS variables.
// Every expected value is written out by hand from the spec's tables.

// The two other routes of Task 2's palette test: a bright base (yellow), and a pastel one (pink).
const BRIGHT = paletteOf({ L: 0.86, C: 0.16, h: 95 }, null);
const PASTEL = paletteOf({ L: 0.82, C: 0.06, h: 340 }, null);

const yearViews = cardViews(recapContext(yearDocument()));
const monthViews = cardViews(recapContext(monthDocument()));
const viewOf = (id: DeckCardId): CardView => yearViews.find((view) => view.id === id)!;

describe("the surface of each card", () => {
  it("paints each card on the surface of spec §7.1 and §8.1", () => {
    expect(SURFACE_OF).toEqual({
      cover: "light", tease: "soft", totals: "base", rhythm: "soft", calendar: "light", longest: "soft", night: "sky",
      bookends: "light", series: "base", platforms: "soft", milestones: "deep", highlight: "base", archetype: "light", badges: "base", summary: "light",
    });
  });

  // `tsc` holds the type to its list: the document's cards without the two of phase 2 and the records card, which is two cards of the deck
  // now (Task 10), and the four that the redesign adds.
  it("has a surface for none of the cards of phase 2, nor for the records card, which is the longest stream and the late night", () => {
    const tease: DeckCardId = "tease";
    // @ts-expect-error `songs` is a card of phase 2, which the deck does not draw
    const songs: DeckCardId = "songs";
    // @ts-expect-error nor is `growth`
    const growth: DeckCardId = "growth";
    // @ts-expect-error `records` is the document's card, and the deck draws it as two of its own
    const records: DeckCardId = "records";
    expect([tease, songs, growth, records]).toHaveLength(4);
    expect(SURFACE_OF).not.toHaveProperty("songs");
    expect(SURFACE_OF).not.toHaveProperty("growth");
    expect(SURFACE_OF).not.toHaveProperty("records");
  });

  // Spec §7.1 and §8.1, card by card and in the order of the deck: a year's fourteen and a month's nine, each on the surface of its own, the highlight
  // being a month's alone. The calendar is a year's stamp book or a month's stamp card, and lies on the light either way.
  it("lays every card of a month and of a year on its own surface", () => {
    expect(yearViews.map((view) => [view.id, surfaceOf(view)])).toEqual([
      ["cover", "light"], ["tease", "soft"], ["totals", "base"], ["rhythm", "soft"], ["calendar", "light"], ["longest", "soft"],
      ["night", "sky"], ["bookends", "light"], ["series", "base"], ["platforms", "soft"], ["milestones", "deep"], ["archetype", "light"],
      ["badges", "base"], ["summary", "light"],
    ]);
    expect(monthViews.map((view) => [view.id, surfaceOf(view)])).toEqual([
      ["cover", "light"], ["tease", "soft"], ["totals", "base"], ["calendar", "light"], ["longest", "soft"], ["night", "sky"],
      ["bookends", "light"], ["highlight", "base"], ["summary", "light"],
    ]);
    expect(viewOf("calendar")).toMatchObject({ variant: "book" });
    expect(monthViews.find((view) => view.id === "calendar")).toMatchObject({ variant: "stamps" });
    // The card's id says its surface, and nothing else does.
    for (const view of [...yearViews, ...monthViews]) expect(surfaceOf(view), view.id).toBe(SURFACE_OF[view.id]);
  });

  // The night was the paper that a card lay on until its task had redrawn it, and the last card was redrawn in release 2's Task 10. The set
  // that held a card there and the surface itself are gone: `tsc` holds the type to its list, and the stylesheet has no paper or tokens for it.
  it("has no night surface for a card", () => {
    // @ts-expect-error the night is no surface any more
    const night: Surface = "night";
    expect(surfaceModule).not.toHaveProperty("LEGACY_CARDS");
    expect(Object.values(SURFACE_OF)).not.toContain(night);
    // Not only the deck of a full year and of a month: a year at its edges and a debut year have fewer cards, on the same surfaces.
    for (const document of [yearDocument(), yearEdgeDocument(), yearDebutDocument(), monthDocument()]) {
      for (const view of cardViews(recapContext(document))) expect(surfaceOf(view), view.id).not.toBe(night);
    }
    expect(selectorsContaining("recap-surface-night")).toEqual([]);
    expect(selectorsContaining("recap-tokens-night")).toEqual([]);
  });
});

/** The CSS variable that holds a palette's role: `onBase` is `--recap-on-base`. */
const roleVar = (role: string) => `--recap-${role.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;

/** The colour of a dot, `rgba(r, g, b, a)`, laid over a surface of the colour `under`, "#RRGGBB": what the eye sees there, as "#RRGGBB". */
function overDot(under: string, dot: string): string {
  const [red, green, blue, alpha] = dot.match(/[\d.]+/g)!.map(Number) as [number, number, number, number];
  const below = [1, 3, 5].map((at) => Number.parseInt(under.slice(at, at + 2), 16));
  return `#${[red, green, blue].map((channel, index) => Math.round(below[index]! + (channel - below[index]!) * alpha).toString(16).padStart(2, "0")).join("")}`;
}

describe("paletteVars", () => {
  it("writes the palette's eleven roles as they are", () => {
    const vars: Record<string, string> = paletteVars(BRIGHT);
    expect(PALETTE_ROLES).toHaveLength(11);
    for (const role of PALETTE_ROLES) expect(vars[roleVar(role)], role).toBe(BRIGHT[role]);
    expect(roleVar("onBase")).toBe("--recap-on-base");
  });

  it("writes the palette's roles and the base's own tokens for a vivid palette", () => {
    expect(paletteVars(DEFAULT_PALETTE)).toMatchObject({
      "--recap-base": "#D33086", "--recap-on-base": "#FFFFFF", "--recap-light-dots": "#FFCFE1",
      "--recap-strong-22": "rgba(143, 27, 88, 0.22)", "--recap-ink-20": "rgba(81, 7, 47, 0.2)",
      "--recap-base-dots": "rgba(81, 7, 47, 0.13)", "--recap-base-progress-off": "rgba(255, 255, 255, 0.3)",
      "--recap-base-share-bg": "#FFFFFF", "--recap-base-share-fg": "#51072F", "--recap-base-next-bg": "transparent",
      "--recap-base-next-border": "rgba(255, 255, 255, 0.6)", "--recap-base-next-fg": "#FFFFFF", "--recap-base-focus": "#FFFFFF",
    });
  });

  it("gives a bright palette's base dark buttons and a dark ring", () => {
    expect(BRIGHT.route).toBe("bright");
    expect(paletteVars(BRIGHT)).toMatchObject({
      "--recap-base-share-bg": "#352B00", "--recap-base-share-fg": "#FFFFFF", "--recap-base-dots": "rgba(255, 255, 255, 0.3)",
      "--recap-base-progress-off": "rgba(41, 33, 0, 0.2)", "--recap-base-next-bg": "#FFFFFF", "--recap-base-next-border": "transparent",
      "--recap-base-next-fg": "#352B00", "--recap-base-focus": "#352B00",
    });
  });

  it("gives a pastel palette's base the same dark buttons and dark ring", () => {
    expect(PASTEL.route).toBe("pastel");
    expect(paletteVars(PASTEL)).toMatchObject({
      "--recap-base-share-bg": "#3F1E35", "--recap-base-share-fg": "#FFFFFF", "--recap-base-dots": "rgba(255, 255, 255, 0.3)",
      "--recap-base-progress-off": "rgba(57, 26, 48, 0.2)", "--recap-base-next-bg": "#FFFFFF", "--recap-base-next-border": "transparent",
      "--recap-base-next-fg": "#3F1E35", "--recap-base-focus": "#3F1E35",
    });
  });

  // PR #8. The base's text is read over its dots as well as over its colour. White dots took white text on a vivid base down to 3.65:1
  // (3.90 on the default palette), under the 4.5 of normal text: a vivid base's dots are its ink now, and a light base's stay white.
  it("keeps the base's text at 4.5:1 or more over its dots, on every palette that the generator makes and its checks pass", () => {
    const made: Palette[] = [DEFAULT_PALETTE, BRIGHT, PASTEL];
    for (const L of [0.45, 0.55, 0.65, 0.75, 0.85]) {
      for (const C of [0.05, 0.11, 0.17, 0.23, 0.29]) {
        for (let h = 0; h < 360; h += 30) made.push(paletteOf({ L, C, h }, null));
      }
    }
    const shipped = made.filter((palette) => checkPalette(palette).length === 0);
    expect(shipped.filter((palette) => palette.route === "vivid").length).toBeGreaterThan(50);
    expect(shipped.filter((palette) => palette.route !== "vivid").length).toBeGreaterThan(50);
    for (const palette of shipped) {
      const dot = overDot(palette.base, paletteVars(palette)["--recap-base-dots"]);
      expect(contrastRatio(palette.onBase, dot), `${palette.route} ${palette.base}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("writes the colours that the light and the soft surfaces take from the palette", () => {
    expect(paletteVars(BRIGHT)).toMatchObject({
      "--recap-light-dots": "#ECDFAE", "--recap-strong-22": "rgba(95, 79, 0, 0.22)", "--recap-ink-20": "rgba(53, 43, 0, 0.2)",
    });
    expect(paletteVars(PASTEL)).toMatchObject({
      "--recap-light-dots": "#F1D5E7", "--recap-strong-22": "rgba(118, 58, 100, 0.22)", "--recap-ink-20": "rgba(63, 30, 53, 0.2)",
    });
  });

  it("writes the dots of the light surface halfway between its light and soft, a half rounding up, and two digits for each channel", () => {
    const dark: Palette = { ...DEFAULT_PALETTE, light: "#000000", soft: "#0B0B0B" };
    expect(paletteVars(dark)["--recap-light-dots"]).toBe("#060606");
  });

  it("writes these 22 properties and no other", () => {
    expect(Object.keys(paletteVars(DEFAULT_PALETTE)).sort()).toEqual([
      "--recap-accent", "--recap-bar", "--recap-base", "--recap-base-dots", "--recap-base-focus", "--recap-base-next-bg",
      "--recap-base-next-border", "--recap-base-next-fg", "--recap-base-progress-off", "--recap-base-share-bg", "--recap-base-share-fg",
      "--recap-deep", "--recap-ink", "--recap-ink-20", "--recap-light", "--recap-light-dots", "--recap-line", "--recap-on-base",
      "--recap-sky", "--recap-soft", "--recap-strong", "--recap-strong-22",
    ]);
  });
});

const SURFACES: readonly Surface[] = ["light", "soft", "base", "deep", "sky"];
const TOKENS = ["bg", "fg", "dots", "progress-on", "progress-off", "share-bg", "share-fg", "next-bg", "next-border", "next-fg", "focus"] as const;
type Token = (typeof TOKENS)[number];

/** The deep surface's tokens, which the sky takes as they are, but for the colour of the background (spec §6's last row). */
const DEEP_TOKENS: Record<Token, string> = {
  bg: "var(--recap-deep)", fg: "#FFFFFF", dots: "rgba(255, 255, 255, 0.07)", "progress-on": "#FDE68A", "progress-off": "rgba(255, 255, 255, 0.28)",
  "share-bg": "#FFFFFF", "share-fg": "var(--recap-ink)", "next-bg": "transparent", "next-border": "rgba(255, 255, 255, 0.6)", "next-fg": "#FFFFFF",
  focus: "#FFFFFF",
};

/** The table of spec §6: what each surface sets for the bars and the dots, as the stylesheet writes it. */
const TOKENS_OF: Record<Surface, Record<Token, string>> = {
  light: {
    bg: "var(--recap-light)", fg: "var(--recap-ink)", dots: "var(--recap-light-dots)", "progress-on": "var(--recap-strong)",
    "progress-off": "var(--recap-strong-22)", "share-bg": "var(--recap-ink)", "share-fg": "#FFFFFF", "next-bg": "#FFFFFF",
    "next-border": "var(--recap-line)", "next-fg": "var(--recap-ink)", focus: "var(--recap-ink)",
  },
  soft: {
    bg: "var(--recap-soft)", fg: "var(--recap-ink)", dots: "rgba(255, 255, 255, 0.45)", "progress-on": "var(--recap-ink)",
    "progress-off": "var(--recap-ink-20)", "share-bg": "var(--recap-ink)", "share-fg": "#FFFFFF", "next-bg": "#FFFFFF",
    "next-border": "#FFFFFF", "next-fg": "var(--recap-ink)", focus: "var(--recap-ink)",
  },
  base: {
    bg: "var(--recap-base)", fg: "var(--recap-on-base)", dots: "var(--recap-base-dots)", "progress-on": "var(--recap-on-base)",
    "progress-off": "var(--recap-base-progress-off)", "share-bg": "var(--recap-base-share-bg)", "share-fg": "var(--recap-base-share-fg)",
    "next-bg": "var(--recap-base-next-bg)", "next-border": "var(--recap-base-next-border)", "next-fg": "var(--recap-base-next-fg)",
    focus: "var(--recap-base-focus)",
  },
  deep: DEEP_TOKENS,
  sky: { ...DEEP_TOKENS, bg: "var(--recap-sky)" },
};

describe.each(SURFACES)("the %s surface, in globals.css", (surface) => {
  it("sets the tokens of spec §6 for the bars, the dots and the ring", () => {
    const expected = Object.fromEntries(TOKENS.map((token) => [`--surface-${token}`, TOKENS_OF[surface][token]]));
    expect(customPropertiesOf(`.recap-tokens-${surface}`)).toEqual(expected);
  });

  it("is those tokens and the paint: its colour, its text and a dot of 3 px every 18 px", () => {
    expect(customPropertiesOf(`.recap-surface-${surface}`)).toEqual(customPropertiesOf(`.recap-tokens-${surface}`));
    const paint = allDeclarationsOf(`.recap-surface-${surface}`).join(" ");
    expect(paint).toContain("background-color: var(--surface-bg);");
    expect(paint).toContain("color: var(--surface-fg);");
    expect(paint).toContain("background-image: radial-gradient(circle, var(--surface-dots) 1.5px, transparent 1.6px);");
    expect(paint).toContain("background-size: 18px 18px;");
  });
});

// The city of the late night (spec §5.6, R26) is the sky's own paper: two blocks of black that stand on its bottom edge and run to its sides,
// under the lit window of the card and over the dots. A card's content is cut off at the edge of its area, so only the paper reaches the edge
// of the page or of an image. How high each block is depends on what the card has under its window (NightCard stands it on the bottom of its
// area), which is not the same on the page, in a story and in a post. jsdom lays nothing out, so the numbers are written here as the
// stylesheet has them, worked out in its comment from the card's sizes and measured in a browser (Task 10's report), and what is checked on
// top of them is how the layers are drawn and how the heights compare.
describe("the city that the sky paints, in globals.css", () => {
  const PAGE = ".recap-surface-sky";
  const STORY = ".recap-surface-sky.recap-share-story";
  const POST = ".recap-surface-sky.recap-share-post";
  const DOTS = "radial-gradient(circle, var(--surface-dots) 1.5px, transparent 1.6px)";
  /** The three layers of the background, the left block, the right block and the dots, each at the size that the rule of `selector` gives it. */
  const sizesOf = (selector: string) => commaList(propertyOf(selector, "background-size")!);
  /** A block's share of the paper's width, and its height in px (the first of them for the right block of the page, which a short screen holds lower). */
  const widthOf = (size: string) => Number(/^(\d+)%/.exec(size)![1]);
  const heightOf = (size: string) => Number(/(\d+)px/.exec(size)![1]);

  it("is two blocks of black, 40% on the left and 25% on the right, over the dots, drawn once each, on the bottom edge from each side", () => {
    expect(commaList(propertyOf(PAGE, "background-image")!)).toEqual([
      "linear-gradient(rgba(0, 0, 0, 0.4), rgba(0, 0, 0, 0.4))", "linear-gradient(rgba(0, 0, 0, 0.25), rgba(0, 0, 0, 0.25))", DOTS,
    ]);
    expect(commaList(propertyOf(PAGE, "background-position")!)).toEqual(["left bottom", "right bottom", "0 0"]);
    expect(commaList(propertyOf(PAGE, "background-repeat")!)).toEqual(["no-repeat", "no-repeat", "repeat"]);
    // Under the three layers the paper is still the colour of the surface.
    expect(propertyOf(PAGE, "background-color")).toBe("var(--surface-bg)");
  });

  it("is 241 and 359 px high on the page, 169 and 287 in a story and 110 and 160 in a post, 28% and 72% of the width", () => {
    // The tall block of the page keeps 12 px under the digits of the clock on a screen with little room: 100% - 262px when there is none to
    // spare, and 50% + 32px when there is. The others are the heights that the card's window needs, which the stylesheet's comment works out.
    expect(sizesOf(PAGE)).toEqual(["28% 241px", "72% min(359px, calc(50% + 32px), calc(100% - 262px))", "18px 18px"]);
    expect(sizesOf(STORY)).toEqual(["28% 169px", "72% 287px", "18px 18px"]);
    expect(sizesOf(POST)).toEqual(["28% 110px", "72% 160px", "18px 18px"]);
  });

  it("runs from one side of the paper to the other, a short block on the left and a tall one on the right, on the page, in a story and in a post", () => {
    for (const selector of [PAGE, STORY, POST]) {
      const [left, right, dots] = sizesOf(selector);
      expect(widthOf(left!) + widthOf(right!), selector).toBe(100);
      expect(widthOf(left!), selector).toBeLessThan(widthOf(right!));
      expect(heightOf(right!), selector).toBeGreaterThan(heightOf(left!));
      expect(dots, selector).toBe("18px 18px");
    }
  });

  it("is lower in a post than in a story, and in a story than on the page: the post has one row of windows, and the page a link", () => {
    const [page, story, post] = [PAGE, STORY, POST].map((selector) => sizesOf(selector).slice(0, 2).map(heightOf));
    expect(post![0]).toBeLessThan(story![0]!);
    expect(post![1]).toBeLessThan(story![1]!);
    expect(story![0]).toBeLessThan(page![0]!);
    expect(story![1]).toBeLessThan(page![1]!);
  });

  it("is sized with no custom property of its own: the sky's are the deep surface's, as they were", () => {
    for (const selector of [PAGE, STORY, POST]) expect(allDeclarationsOf(selector).at(-1), selector).not.toMatch(/(?:^|\s)--[\w-]+:/);
  });

  it("is the sky's alone: no other surface has the blocks, and only the sky has a rule for a story and for a post", () => {
    for (const surface of SURFACES.filter((name) => name !== "sky")) {
      expect(propertyOf(`.recap-surface-${surface}`, "background-position"), surface).toBeUndefined();
      expect(propertyOf(`.recap-surface-${surface}`, "background-repeat"), surface).toBeUndefined();
    }
    const sized = GLOBALS_CSS.match(/\.recap-surface-[\w-]+\.recap-share-[\w-]+/g) ?? [];
    expect([...new Set(sized)].sort()).toEqual([POST, STORY]);
  });
});

describe("what the stylesheet reads from the palette", () => {
  it("is only what paletteVars writes", () => {
    const written = new Set(Object.keys(paletteVars(DEFAULT_PALETTE)));
    const read = SURFACES.flatMap((surface) => Object.values(customPropertiesOf(`.recap-tokens-${surface}`)))
      .flatMap((value) => [...value.matchAll(/var\((--recap-[\w-]+)\)/g)].map((match) => match[1]!));
    expect(read.length).toBeGreaterThan(30);
    for (const name of read) expect(written.has(name), name).toBe(true);
  });

  it("maps every role and every token to a colour that a card can name, as bg-recap-light and text-surface-fg", () => {
    const theme = /@theme inline\s*\{([^}]*)\}/.exec(GLOBALS_CSS)?.[1];
    expect(theme).toBeDefined();
    for (const role of ["base", "on-base", "light", "soft", "line", "strong", "ink", "deep", "accent", "bar", "sky"]) {
      expect(theme, role).toContain(`--color-recap-${role}: var(--recap-${role});`);
    }
    for (const token of TOKENS) expect(theme, token).toContain(`--color-surface-${token}: var(--surface-${token});`);
  });
});
