"use client";

import { formatTotalHours } from "@/lib/recap/format";
import type { TotalsView } from "@/lib/recap/views/basics";
import { CountUp } from "../CountUp";
import { useMotionPhase } from "../motion";
import { NoBreakUnits } from "../NoBreakUnits";
import { Sparkle } from "../Sparkle";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { heldName } from "./nameWidth";

interface Sizes {
  lead: string;
  /** The hours, and the hours when they have four characters or more (「1,620」, 「23.9」), which are wider and would not leave the unit its room. */
  hours: string;
  hoursLong: string;
  unit: string;
  conversion: string;
  boxValue: string;
  boxLabel: string;
  /** The padding of a box and the space between the parts of the card. */
  box: string;
  gap: string;
}

/**
 * Spec §12 sets the sizes: a lead at 18 px, the number at about 120 px (the mockup's 270 px could not hold a number of three digits). The
 * story is the page's card as it is, for 360 px of width and 640 of height hold it; a post has 450 px, so the same parts are smaller.
 * A frame is a picture of fixed size, and its sizes are pixels in the classes as well as on the page (what a frame may not hold is rem and
 * viewport units, which these are not).
 *
 * A page under 360 px sets a number of four characters or more a step smaller: at 320 px, 「1,620」 (and 「120.3」, as wide) at 88 px left the
 * turned corner of its pill 1.35 px past the card's area, which cut it, and at 84 px the corner is 8.5 px inside. A frame is 360 px wide
 * whatever the screen and takes no step.
 */
const SIZES: Record<CardMode, Sizes> = {
  page: {
    lead: "text-[18px]", hours: "text-[120px]", hoursLong: "text-[88px] max-[359px]:text-[84px]", unit: "text-[26px]", conversion: "text-[18px]",
    boxValue: "text-[34px]", boxLabel: "text-[15px]", box: "px-3 py-3", gap: "gap-4",
  },
  story: {
    lead: "text-[18px]", hours: "text-[120px]", hoursLong: "text-[88px]", unit: "text-[26px]", conversion: "text-[18px]",
    boxValue: "text-[34px]", boxLabel: "text-[15px]", box: "px-3 py-3", gap: "gap-4",
  },
  post: {
    lead: "text-[15px]", hours: "text-[84px]", hoursLong: "text-[64px]", unit: "text-[20px]", conversion: "text-[15px]",
    boxValue: "text-[26px]", boxLabel: "text-[12px]", box: "px-2.5 py-2", gap: "gap-3",
  },
};

/**
 * The total hours (spec §7.4): the sentence that leads into the hours, the hours at about 120 px with 「小時」 on a pill of the accent tucked
 * under the number's corner, what they come to in days in two lines, and the sessions and the days streamed in two white boxes with a
 * punch between them, like a ticket's. On the page the number counts up from 0 once, when the card comes into view (spec §10); an image
 * is drawn at the number's end, since a picture does not count. Under a day the view has no conversion, and the card has none. The hours
 * are whole, or have one decimal where whole hours would print 0 or less than the longest stream (the view's `hoursTenths`): the count
 * writes every step in their form, 「0.0」 to 「5.9」, and a decimal has the size that its characters take, as a whole number has.
 *
 * The motion is the card's: its root holds the ref that watches it and the phase in `data-motion` (motion.ts), and a share frame draws its
 * own copy of the card, with its own `still` phase, outside this one's subtree. CountUp's digits take their look from the
 * element around them, since a still number is a bare text node (the ruling of Task 4), so the number's element is the one that is styled.
 * While the number counts, it is a grid of one cell that an invisible copy of the final number (the sizer) holds at the final width, with
 * the digits at its right: the pill under the number's corner follows its width, and would otherwise slide a digit's width each time the
 * count adds one. A still number is its final text alone and needs no sizer.
 *
 * The lead carries the VTuber's name and breaks as a headline does (HEADLINE): only at a space or after a punctuation mark, balanced. It holds
 * the name whole, as a NameLead does (NoBreakUnits' `whole`): on real data a name with a separator dot was split at its dot at 320 px, and now,
 * where the name does not fit on the line, the whole of it goes to the next. A name of two spellings is held a spelling at a time and breaks
 * after its slash. A line may break right before the name, after the 「，」, where NoBreakUnits writes a `<wbr>`: under `keep-all` WebKit does not
 * break between the 「，」 and the held name, and drew 「…<name>一共」 over 「播了」 at 320 px, where Chromium draws 「2026 年，」 over 「<name>一共播了」.
 * Which name the lead holds is heldName's to say, as for a NameLead: not one with a spelling wider than the narrowest line that a lead is set on,
 * which would run out of the card in a span that does not wrap, and not one beyond the longest that is published, whatever its spellings. The
 * price is a run with no space that is wider than its line, which a long kana name and the 「一共播了」 after it can make: it is cut where the line
 * ends (`wrap-anywhere`, without which forty letters with no space ran 71 px out of the card), never inside a name that is held, and that can
 * leave 「播了」 alone. The colours are the palette's roles, through the surface's own tokens, so that a bright or a pastel palette reads as well
 * as a vivid one.
 */
export function TotalsCard({ view, mode }: { view: TotalsView; mode: CardMode }) {
  const [ref, phase] = useMotionPhase<HTMLDivElement>(mode === "page");
  const sizes = SIZES[mode];
  const format = (value: number) => formatTotalHours(value, view.hoursTenths);
  return (
    <div ref={ref} data-testid="totals" data-motion={phase} className={`relative flex flex-col text-surface-fg ${sizes.gap}`}>
      <p className={`${sizes.lead} leading-[1.4] ${HEADLINE}`}><NoBreakUnits text={view.lead} whole={heldName(view.name)} /></p>
      <h2 aria-label={view.headline} className="relative flex items-end">
        <span className={`recap-num ${view.hours.length > 3 ? sizes.hoursLong : sizes.hours} leading-[0.92] tracking-[-0.04em] tabular-nums`}>
          {phase === "still" ? (
            <CountUp value={view.hoursValue} format={format} phase={phase} />
          ) : (
            <span className="grid justify-items-end">
              <CountUp value={view.hoursValue} format={format} phase={phase} className="col-start-1 row-start-1" />
              <span data-testid="totals-sizer" aria-hidden="true" className="invisible col-start-1 row-start-1">{view.hours}</span>
            </span>
          )}
        </span>
        <span
          className={`${sizes.unit} -mb-2.5 -ml-5 -rotate-7 rounded-full bg-recap-accent px-[18px] py-1.5 leading-[1.2] whitespace-nowrap text-recap-ink`}
        >
          小時
        </span>
      </h2>
      {view.conversion !== null && (
        <p className={`${sizes.conversion} leading-[1.45]`}>
          <span className="block text-balance">{view.conversion[0]}</span>
          <span className="block text-balance"><NoBreakUnits text={view.conversion[1]} /></span>
        </p>
      )}
      <div data-testid="totals-boxes" className="flex gap-3">
        {view.boxes.map((box, index) => (
          <div key={box.label} className={`relative flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1 rounded-[14px] bg-white ${sizes.box}`}>
            <span className={`recap-num ${sizes.boxValue} leading-[1.1] tabular-nums text-recap-strong`}>{box.value}</span>
            <span className={`${sizes.boxLabel} leading-[1.3] whitespace-nowrap text-recap-ink`}>{box.label}</span>
            <span
              data-testid="totals-punch"
              aria-hidden="true"
              className={`absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full bg-surface-bg ${index === 0 ? "-right-[7px]" : "-left-[7px]"}`}
            />
          </div>
        ))}
      </div>
      <Sparkle size={34} color="accent" className="absolute top-[34px] right-[6px]" />
    </div>
  );
}
