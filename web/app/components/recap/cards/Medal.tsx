import type { CSSProperties } from "react";

/**
 * The medal of spec §7.9: a round ring, a light face with a dashed edge, and two ribbons that hang from under it, with up to three lines of words
 * on the face. The highlight card draws it, and so will release 2's milestones card (spec §8.6) in the other colours: `ring` is the sticker yellow
 * or the palette's line colour, and `ribbon` the palette's accent or the sticker yellow.
 *
 * It is drawn at `size`, the ring's width, and everything is in the proportions of the mockup's 230 px medal (month/08-milestone): a ring of 10,
 * an edge of 3, ribbons of 52 by 104 that lean 14 degrees away from each other, under the ring, which covers their tops. The ribbons hang past
 * the ring, so the medal's own box has the room for them under it, and a card that sets the medal down needs no allowance of its own.
 *
 * The sizes of what is written are in the style, since they follow `size` and not a size the stylesheet can know: 18 px over the number, 22 px
 * under it, and the number at 84 px for three characters, as the mockup has its 「300」. A number of one or two characters is larger, one of four or
 * five (「1,000」) is smaller, so that each fits the face; a card gives the longer ones a larger `size` where it has the room. A word that
 * stands alone (a debut's 「出道」) is the medal's one big word, at no more than the 40 px that a headline has.
 *
 * What the class names is the card's: the highlight puts `recap-pop` on it, which pops it once when the card comes into view, and the year's
 * milestones put it on each of theirs, with the `delay` in ms that each starts after (popDelays). The pop owns the medal's `transform` and
 * `opacity` while it plays, so nothing here is tilted or moved by one, and it turns about the ring's centre (`transform-origin`), as the ring is
 * what the eye takes for the medal.
 *
 * The ribbons are for the eye and let a click through: they hang over what lies under the medal. The words are text: the highlight names them
 * for a screen reader (`aria-label` on the heading that holds the medal), and the year's milestones hide them from one, as their captions and
 * heading say the same.
 *
 * A heading holds phrasing content only, so the medal is spans throughout, each set out as a block (the face as a grid), as divs would be.
 */
export interface MedalProps {
  above: string | null;
  value: string | null;
  below: string | null;
  ring: "yellow" | "line";
  ribbon: "accent" | "yellow";
  size: number;
  className?: string;
  /** How long after its card the medal starts to pop, in ms (`animation-delay`). */
  delay?: number;
}

const MOCKUP_SIZE = 230;

/** A length of the mockup's 230 px medal, at this size. */
const at = (size: number, mockup: number): number => Math.round((size * mockup) / MOCKUP_SIZE);

/** The notched tail of a ribbon. */
const RIBBON_CLIP = "polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%)";

/** The size of a number as a share of the medal's: 84 of 230 for three characters, and what still fits the face for the others. */
const VALUE_SHARE: Record<number, number> = { 1: 0.5, 2: 0.45, 3: 0.365, 4: 0.32, 5: 0.304 };
const VALUE_SHARE_LONG = 0.26;

/** The words over and under the number, as a share of the medal's size, never under the 11 px that a page's text has. */
const ABOVE_SHARE = 18 / MOCKUP_SIZE;
const BELOW_SHARE = 22 / MOCKUP_SIZE;
const MIN_WORD = 11;

/** A word that stands alone: the medal's one big word, at no more than a headline's 40 px (spec §12). */
const LONE_SHARE = 0.17;
const LONE_MAX = 40;

/** How far under the ring the ribbons hang, which the medal's box has room for. */
const RIBBON_OVERHANG = 47;

const RING: Record<MedalProps["ring"], string> = { yellow: "bg-[#FDE68A]", line: "bg-recap-line" };
const RIBBON: Record<MedalProps["ribbon"], string> = { accent: "bg-recap-accent", yellow: "bg-[#FDE68A]" };

/** The size of the number's text for a size of medal, in px. */
function valueSize(size: number, characters: number): number {
  return Math.round(size * (VALUE_SHARE[characters] ?? VALUE_SHARE_LONG));
}

export function Medal({ above, value, below, ring, ribbon, size, className, delay }: MedalProps) {
  const ribbonBox = (side: "left" | "right", turn: number): CSSProperties => ({
    top: at(size, 168), [side]: at(size, 50), width: at(size, 52), height: at(size, 104), clipPath: RIBBON_CLIP, transform: `rotate(${turn}deg)`,
  });
  const lone = value === null && (above === null || below === null);
  const word = (share: number, floor: number): CSSProperties => ({ fontSize: Math.max(floor, Math.round(size * share)) });
  const loneWord: CSSProperties = { fontSize: Math.min(LONE_MAX, Math.round(size * LONE_SHARE)) };
  return (
    <span
      data-testid="medal"
      className={`relative block ${className ?? ""}`}
      style={{
        width: size, height: size + at(size, RIBBON_OVERHANG), transformOrigin: `50% ${size / 2}px`,
        animationDelay: delay === undefined ? undefined : `${delay}ms`,
      }}
    >
      <span data-testid="medal-ribbon" aria-hidden="true" className={`pointer-events-none absolute ${RIBBON[ribbon]}`} style={ribbonBox("left", 14)} />
      <span data-testid="medal-ribbon" aria-hidden="true" className={`pointer-events-none absolute ${RIBBON[ribbon]}`} style={ribbonBox("right", -14)} />
      <span data-testid="medal-ring" className={`absolute top-0 left-0 block rounded-full ${RING[ring]}`} style={{ width: size, height: size, padding: at(size, 10) }}>
        <span
          data-testid="medal-face"
          className="grid h-full w-full place-items-center rounded-full border-dashed border-recap-line bg-recap-light text-center text-recap-ink"
          style={{ borderWidth: Math.max(2, at(size, 3)) }}
        >
          {(above !== null || value !== null || below !== null) && (
            <span className="block">
              {above !== null && (
                <span data-testid="medal-above" className="block leading-[1.2]" style={lone ? loneWord : word(ABOVE_SHARE, MIN_WORD)}>{above}</span>
              )}
              {value !== null && (
                <span
                  data-testid="medal-value"
                  className="recap-num block leading-[0.95] tracking-[-0.02em] tabular-nums text-recap-strong"
                  style={{ fontSize: valueSize(size, value.length) }}
                >
                  {value}
                </span>
              )}
              {below !== null && (
                <span
                  data-testid="medal-below"
                  className={`block leading-[1.2] ${value === null ? "" : "mt-1"}`}
                  style={lone ? loneWord : word(BELOW_SHARE, MIN_WORD)}
                >
                  {below}
                </span>
              )}
            </span>
          )}
        </span>
      </span>
    </span>
  );
}
