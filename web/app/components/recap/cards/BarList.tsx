import type { Bar } from "@/lib/recap/views/content";
import { NoBreakUnits } from "../NoBreakUnits";

/**
 * The two fills of a list of bars (UI §11.2): the pink of a list that has a card to itself, and Twitch's blue. Each is written out
 * as a whole class, which is how Tailwind finds it.
 */
const FILLS = { "#F472B6": "bg-[#F472B6]", "#3B82F6": "bg-[#3B82F6]" } as const;

/** A share of the track as a CSS percentage that is exact to the tenth. */
const percent = (ratio: number): string => `${Math.round(ratio * 1000) / 10}%`;

/**
 * The three columns of the grid, written out whole, which is how Tailwind finds them. The name column is as wide as its longest name
 * and no wider than 42% of the list, or 56% where the list is asked to be wide.
 */
const COLUMNS = {
  narrow: "grid-cols-[fit-content(42%)_minmax(0,1fr)_max-content]",
  wide: "grid-cols-[fit-content(56%)_minmax(0,1fr)_max-content]",
} as const;

/**
 * A list of names with a bar for each, as long as its number is to the first's, and the number at its right (UI §6.7). The rows are
 * the lines of one grid: its name column is as wide as its longest name, up to 42% of the list, a name that is longer wraps inside
 * it, and its number column is as wide as its longest number. So every bar starts at one place and ends at one place, and the
 * lengths of the bars can be compared.
 *
 * An image has no scrolling, and its lists have the same names in 286 px: a name of twenty characters is three lines in 42% of
 * them (120 px) and two in 56% (160 px). A list that is `wide` gives its names the 56%. A name that is short does not take it, since the
 * column is as wide as the longest name and no wider, so the bars lose their length only where the names are long.
 *
 * A name is the VTuber's own words (a show's tag, a Twitch category), so it breaks as a text does, between characters, and never
 * ends in 「…」. `overflow-wrap: anywhere` is what lets the column be narrower than a name that has no space in it.
 *
 * The bars are drawn for the eye, and the name and the number of each row are its text.
 */
export function BarList({ bars, color, wide = false }: { bars: Bar[]; color: keyof typeof FILLS; wide?: boolean }) {
  return (
    <ul className={`grid ${wide ? COLUMNS.wide : COLUMNS.narrow} items-center gap-x-2.5 gap-y-1.5`}>
      {bars.map((bar, index) => (
        <li key={`${index}-${bar.label}`} className="contents">
          <span className="text-[13.5px] leading-[1.3] font-bold text-balance text-[#F8FAFC] [overflow-wrap:anywhere]">
            <NoBreakUnits text={bar.label} />
          </span>
          <span aria-hidden="true" className="block h-2 overflow-hidden rounded-full bg-[rgba(255,255,255,0.08)]">
            <span
              data-testid="bar-fill"
              style={{ width: percent(bar.ratio), minWidth: bar.ratio > 0 ? 4 : undefined }}
              className={`block h-full rounded-full ${FILLS[color]}`}
            />
          </span>
          <span className="text-right text-[13px] font-bold whitespace-nowrap text-[#E2E8F0] tabular-nums">{bar.value}</span>
        </li>
      ))}
    </ul>
  );
}
