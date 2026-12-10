import { afterEach, describe, expect, it, vi } from "vitest";
import { LEGACY_CARDS, SURFACE_OF, paletteVars, surfaceOf, type Surface } from "@/app/components/recap/surfaces";
import { DEFAULT_PALETTE, PALETTE_ROLES, checkPalette, contrastRatio, paletteOf, type Palette } from "@/lib/recap/palette";
import type { DeckCardId } from "@/lib/recap/views/context";
import { cardViews, type CardView } from "@/lib/recap/views/labels";
import { monthDocument, recapContext, yearDocument } from "../fixtures/recap";
import { GLOBALS_CSS, allDeclarationsOf, customPropertiesOf } from "./css";

// The frame of the recap deck (spec §6): which surface each card is painted on, and how the palette reaches the page as CSS variables.
// Every expected value is written out by hand from the spec's tables.

// The two other routes of Task 2's palette test: a bright base (yellow), and a pastel one (pink).
const BRIGHT = paletteOf({ L: 0.86, C: 0.16, h: 95 }, null);
const PASTEL = paletteOf({ L: 0.82, C: 0.06, h: 340 }, null);

const yearViews = cardViews(recapContext(yearDocument()));
const viewOf = (id: DeckCardId): CardView => yearViews.find((view) => view.id === id)!;

describe("the surface of each card", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("paints each card on the surface of spec §7.1 and §8.1", () => {
    expect(SURFACE_OF).toEqual({
      cover: "light", tease: "soft", totals: "base", rhythm: "soft", calendar: "light", records: "soft", longest: "soft", night: "sky",
      bookends: "light", series: "base", platforms: "soft", milestones: "deep", highlight: "base", archetype: "light", badges: "base", summary: "light",
    });
  });

  // `tsc` holds the type to its list: the document's cards without the two of phase 2, and the four that the redesign adds.
  it("has a surface for none of the cards of phase 2", () => {
    const tease: DeckCardId = "tease";
    // @ts-expect-error `songs` is a card of phase 2, which the deck does not draw
    const songs: DeckCardId = "songs";
    // @ts-expect-error nor is `growth`
    const growth: DeckCardId = "growth";
    expect([tease, songs, growth]).toHaveLength(3);
    expect(SURFACE_OF).not.toHaveProperty("songs");
    expect(SURFACE_OF).not.toHaveProperty("growth");
  });

  it("keeps a card on the night until it is redrawn, and the year calendar always in this release", () => {
    // Task 8 took the cover and the totals off the list: they are on their own surfaces, and the tease never was on it. Task 9 took the
    // calendar off it, for a month's calendar is the stamp card, which is redrawn: the calendar of a year has no `variant`, and is on the night.
    expect([...LEGACY_CARDS].sort()).toEqual([
      "archetype", "badges", "bookends", "milestones", "platforms", "records", "rhythm", "series", "summary",
    ]);
    expect(surfaceOf(viewOf("calendar"))).toBe("night");
    expect(surfaceOf(viewOf("rhythm"))).toBe("night");
    // The year's twelve cards and the tease: the three that are redrawn are on their own surfaces, and the ten that are not are on the night
    // (the calendar of a year is not redrawn, though its id is off the list).
    expect(yearViews).toHaveLength(13);
    expect(yearViews.map((view) => [view.id, surfaceOf(view)])).toEqual([
      ["cover", "light"], ["tease", "soft"], ["totals", "base"], ["rhythm", "night"], ["calendar", "night"], ["records", "night"],
      ["bookends", "night"], ["series", "night"], ["platforms", "night"], ["milestones", "night"], ["archetype", "night"], ["badges", "night"],
      ["summary", "night"],
    ]);
  });

  // The cover and the totals leave the night (spec §7.1: the cover is light, the totals the VTuber's own base), and the tease is soft.
  it("leaves the cover, the tease and the totals off the night", () => {
    expect(LEGACY_CARDS.has("cover")).toBe(false);
    expect(LEGACY_CARDS.has("tease")).toBe(false);
    expect(LEGACY_CARDS.has("totals")).toBe(false);
    expect(surfaceOf(viewOf("cover"))).toBe("light");
    expect(surfaceOf(viewOf("tease"))).toBe("soft");
    expect(surfaceOf(viewOf("totals"))).toBe("base");
    const month = cardViews(recapContext(monthDocument()));
    expect(month.slice(0, 3).map((view) => surfaceOf(view))).toEqual(["light", "soft", "base"]);
  });

  // Task 9 redraws the calendar of a month as the stamp card, on the light surface of spec §7.1, and leaves a year's on the night.
  it("lays a month's stamp card on the light surface, and a year's calendar on the night", () => {
    expect(LEGACY_CARDS.has("calendar")).toBe(false);
    const month = cardViews(recapContext(monthDocument()));
    const calendar = month.find((view) => view.id === "calendar")!;
    expect(calendar).toMatchObject({ variant: "stamps" });
    expect(surfaceOf(calendar)).toBe("light");
    expect(surfaceOf(viewOf("calendar"))).toBe("night");
    expect(month.map((view) => [view.id, surfaceOf(view)])).toEqual([
      ["cover", "light"], ["tease", "soft"], ["totals", "base"], ["calendar", "light"], ["records", "night"], ["bookends", "night"],
      ["summary", "night"],
    ]);
  });

  it("gives a card its own surface once its id is off the list", () => {
    const listed = LEGACY_CARDS.has.bind(LEGACY_CARDS);
    vi.spyOn(LEGACY_CARDS, "has").mockImplementation((id) => id !== "rhythm" && id !== "bookends" && listed(id));
    expect(surfaceOf(viewOf("rhythm"))).toBe("soft");
    expect(surfaceOf(viewOf("bookends"))).toBe("light");
    expect(surfaceOf(viewOf("series"))).toBe("night");
  });

  it("keeps the year's calendar, which has no `variant`, on the night when the list no longer holds `calendar`", () => {
    vi.spyOn(LEGACY_CARDS, "has").mockReturnValue(false);
    const calendar = viewOf("calendar");
    expect(surfaceOf(calendar)).toBe("night");
    // A month's stamp card carries a `variant`, and is the light card of spec §7.1.
    const stamps = cardViews(recapContext(monthDocument())).find((view) => view.id === "calendar")!;
    expect(stamps).toMatchObject({ variant: "stamps" });
    expect(surfaceOf(stamps)).toBe("light");
    // The cards with no `variant` of their own are not held on the night by the rule for the calendar.
    expect(surfaceOf(viewOf("cover"))).toBe("light");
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
    const vars = paletteVars(BRIGHT);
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
      const dot = overDot(palette.base, paletteVars(palette)["--recap-base-dots"]!);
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

const SURFACES: readonly Surface[] = ["light", "soft", "base", "deep", "sky", "night"];
const TOKENS = ["bg", "fg", "dots", "progress-on", "progress-off", "share-bg", "share-fg", "next-bg", "next-border", "next-fg", "focus"] as const;
type Token = (typeof TOKENS)[number];

/** The deep surface's tokens, which the sky and the night take as they are, but for the colour of the background (spec §6's last row). */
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
  night: DEEP_TOKENS,
};

describe.each(SURFACES)("the %s surface, in globals.css", (surface) => {
  it("sets the tokens of spec §6 for the bars, the dots and the ring", () => {
    const expected = Object.fromEntries(TOKENS.map((token) => [`--surface-${token}`, TOKENS_OF[surface][token]]));
    expect(customPropertiesOf(`.recap-tokens-${surface}`)).toEqual(expected);
  });

  it("is those tokens and the paint: its colour, its text and, but on the night, a dot of 3 px every 18 px", () => {
    expect(customPropertiesOf(`.recap-surface-${surface}`)).toEqual(customPropertiesOf(`.recap-tokens-${surface}`));
    const paint = allDeclarationsOf(`.recap-surface-${surface}`).join(" ");
    expect(paint).toContain("background-color: var(--surface-bg);");
    expect(paint).toContain("color: var(--surface-fg);");
    if (surface === "night") {
      // The night's own gradient is the paint of `.recap-night`, which `Paper` adds beside this class.
      expect(paint).not.toContain("background-image");
      expect(paint).not.toContain("background-size");
    } else {
      expect(paint).toContain("background-image: radial-gradient(circle, var(--surface-dots) 1.5px, transparent 1.6px);");
      expect(paint).toContain("background-size: 18px 18px;");
    }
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
