// Where each card of the deck lies and how the VTuber's palette reaches the page (spec §6, §7.1 and §8.1). Types only come in from the
// rest of the recap: the deck loads this file, and share.test.ts holds it to not loading the channel registry.
import type { Palette } from "@/lib/recap/palette";
import type { DeckCardId } from "@/lib/recap/views/context";
import type { CardView } from "@/lib/recap/views/labels";

/**
 * The paper a card is painted on, and what its bars take their colours from. `light`, `soft`, `base` and `deep` are the VTuber's own; `sky`
 * is the late-night card's (spec §5.6); `night` is the old look, which every card has until its task redraws it (P15).
 */
export type Surface = "light" | "soft" | "base" | "deep" | "sky" | "night";

/** The surface of each card of the deck, from the tables of spec §7.1 and §8.1. */
export const SURFACE_OF: Record<DeckCardId, Exclude<Surface, "night">> = {
  cover: "light",
  tease: "soft",
  totals: "base",
  rhythm: "soft",
  calendar: "light",
  longest: "soft",
  night: "sky",
  bookends: "light",
  series: "base",
  platforms: "soft",
  milestones: "deep",
  highlight: "base",
  archetype: "light",
  badges: "base",
  summary: "light",
};

/**
 * The cards that are still drawn the way the night drew them (P15): every card that had a component before the redesign, but for the ones
 * that a task has redrawn since: the cover and the totals (Task 8; the tease, which is new, was never on the list), the calendar, which
 * a month draws as the stamp card (Task 9), the records, which is the longest stream and the late night now (Task 10; the two never were
 * on the list), the first and last streams (Task 11; the highlight, which is new, was never on the list either) and the summary, which is the
 * collector's card (Task 12, the last card that release 1 redraws). A card lies on the night, inside the light deck, until its task has redrawn it
 * and taken its id off this list: the six that were left are the ones that release 2 redraws, and its Task 4 has redrawn the rhythm.
 */
export const LEGACY_CARDS: ReadonlySet<DeckCardId> = new Set<DeckCardId>([
  "series", "platforms", "milestones", "archetype", "badges",
]);

/**
 * The surface a card lies on: the night while its card is one of the legacy ones, and its own once it is not. The calendar is not on the list,
 * for the stamp card of a month is redrawn; the calendar of a year has no `variant`, as the stamp card has, and it is drawn the old way in
 * every release of the redesign that has a month alone, so it stays on the night.
 */
export function surfaceOf(view: CardView): Surface {
  if (LEGACY_CARDS.has(view.id)) return "night";
  if (view.id === "calendar" && !("variant" in view)) return "night";
  return SURFACE_OF[view.id];
}

/** A colour as its three channels, from "#RRGGBB". */
function channelsOf(hex: string): [number, number, number] {
  return [Number.parseInt(hex.slice(1, 3), 16), Number.parseInt(hex.slice(3, 5), 16), Number.parseInt(hex.slice(5, 7), 16)];
}

/** A colour at an alpha, as the CSS writes it: `rgba(143, 27, 88, 0.22)`. */
function withAlpha(hex: string, alpha: number): string {
  const [red, green, blue] = channelsOf(hex);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

/** The colour halfway between two, channel by channel, a half rounding up, as "#RRGGBB" in upper case. */
function halfway(from: string, to: string): string {
  const [a, b] = [channelsOf(from), channelsOf(to)];
  return `#${a.map((channel, index) => Math.round((channel + b[index]!) / 2).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

const WHITE = "#FFFFFF";

/**
 * The CSS custom properties that make a palette the page's colours: the eleven roles as they are, the three colours that the light and
 * the soft surfaces derive from them, and the tokens of the base surface, which depend on the route (spec §6's table). A vivid base is white
 * on a strong colour. A bright or a pastel base is dark on a light one, so its buttons and its ring turn dark and its dots stronger.
 *
 * Text on the base is read over its dots as well as over its colour, so a dot may only take the base away from its text. A light base's
 * dots are white, which lightens it under dark text. A vivid base's are its ink at 13%, which keeps white text at 4.5:1 or more on every
 * palette whose checks pass: a dot is no lighter than the lighter of the base and the ink (the blend of two colours is no lighter than
 * the lighter one), white is 4.5:1 on the base (onBase/base), and it is 7:1 on the ink (ink/light, and light is no lighter than white).
 * White dots at 13% took that text down to 3.65:1 (PR #8).
 */
export function paletteVars(palette: Palette): Record<string, string> {
  const vivid = palette.route === "vivid";
  return {
    "--recap-base": palette.base,
    "--recap-on-base": palette.onBase,
    "--recap-light": palette.light,
    "--recap-soft": palette.soft,
    "--recap-line": palette.line,
    "--recap-strong": palette.strong,
    "--recap-ink": palette.ink,
    "--recap-deep": palette.deep,
    "--recap-accent": palette.accent,
    "--recap-bar": palette.bar,
    "--recap-sky": palette.sky,
    "--recap-light-dots": halfway(palette.light, palette.soft),
    "--recap-strong-22": withAlpha(palette.strong, 0.22),
    "--recap-ink-20": withAlpha(palette.ink, 0.2),
    "--recap-base-dots": vivid ? withAlpha(palette.ink, 0.13) : withAlpha(WHITE, 0.3),
    "--recap-base-progress-off": vivid ? withAlpha(WHITE, 0.3) : withAlpha(palette.onBase, 0.2),
    "--recap-base-share-bg": vivid ? WHITE : palette.ink,
    "--recap-base-share-fg": vivid ? palette.ink : WHITE,
    "--recap-base-next-bg": vivid ? "transparent" : WHITE,
    "--recap-base-next-border": vivid ? withAlpha(WHITE, 0.6) : "transparent",
    "--recap-base-next-fg": vivid ? WHITE : palette.ink,
    "--recap-base-focus": vivid ? WHITE : palette.ink,
  };
}
