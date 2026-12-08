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
 * A list of names with a bar for each, as long as its number is to the first's, and the number at its right (UI §6.7). The rows are
 * the lines of one grid: its name column is as wide as its longest name, up to 42% of the list, a name that is longer wraps inside
 * it, and its number column is as wide as its longest number. So every bar starts at one place and ends at one place, and the
 * lengths of the bars can be compared.
 *
 * A name is the VTuber's own words (a show's tag, a Twitch category), so it breaks as a text does, between characters, and never
 * ends in 「…」. `overflow-wrap: anywhere` is what lets the column be narrower than a name that has no space in it.
 *
 * The bars are drawn for the eye, and the name and the number of each row are its text.
 */
export function BarList({ bars, color }: { bars: Bar[]; color: keyof typeof FILLS }) {
  return (
    <ul className="grid grid-cols-[fit-content(42%)_minmax(0,1fr)_max-content] items-center gap-x-2.5 gap-y-1.5">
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
