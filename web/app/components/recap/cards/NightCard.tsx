import { ExternalLink } from "lucide-react";
import type { NightView } from "@/lib/recap/views/time";
import { glueUnits, NoBreakUnits } from "../NoBreakUnits";
import { Sparkle } from "../Sparkle";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";

interface Sizes {
  /** The room under the scene that the link's target hangs into: it is 12 px past the link on each side, and past the card's own box that would make the area scroll. */
  root: string;
  lead: string;
  /** The part of the day on its pill. */
  day: string;
  /** The clock when it has four characters (「4:00」) and when it has five (「12:05」), the wider one a step smaller so that it fits the 320 px of a frame. */
  clock: readonly [string, string];
  moon: string;
  /** The space between the parts of the card, between the pill and the clock, and how far the clock, which has room under its digits, is drawn down to the window. */
  gap: string;
  headGap: string;
  headPull: string;
  /** The room over the lit window, which the city's tall block rises into, and the window's own padding. */
  scene: string;
  panel: string;
  title: string;
  /** The title's clamp: two lines, and one in a post. */
  clamp: string;
  /** The windows of the city: how many rows of five, how tall each is, and the space over them and between them. */
  windows: number;
  windowHeight: string;
  windowsAt: string;
  star: number;
}

/**
 * Spec §12 sets the sizes, the mockup (month/06-night) the rest: a lead at 18 px (the mockup's 22 is more than the spec has a size for), the
 * clock at 132 px, the top of the range (76 to 132), and its pill at 16 px; the title in the lit window is 18 px, the mockup's 19 rounded to
 * the spec's body, and the rest of the window 14. A clock of five characters is smaller. The story is the page's card as it is. A post has 450 px
 * for the frame's own parts as well as the card, so the same parts are smaller, and it has what spec §11 gives it: the lead, the time, a
 * shorter city (one row of windows) and the title on one line, but not the day it began and not the word that it is the longest too.
 *
 * What the sky's city is high (globals.css) is worked out from these: how far the window's panel and its windows stand over the bottom of
 * the page or the image, and how tall the panel can be. Change a size here, and that is to be changed there.
 */
const SIZES: Record<CardMode, Sizes> = {
  page: {
    root: "pb-3", lead: "text-[18px]", day: "text-[16px] px-3.5 py-[5px]", clock: ["text-[132px]", "text-[108px]"], moon: "h-16 w-16", gap: "gap-3", headGap: "gap-1", headPull: "-mb-3",
    scene: "mt-[26px]", panel: "px-[18px] py-4", title: "text-[18px]", clamp: "line-clamp-2", windows: 10, windowHeight: "h-[18px]", windowsAt: "mt-6 mb-3",
    star: 26,
  },
  story: {
    root: "", lead: "text-[18px]", day: "text-[16px] px-3.5 py-[5px]", clock: ["text-[132px]", "text-[108px]"], moon: "h-16 w-16", gap: "gap-3", headGap: "gap-1", headPull: "-mb-3",
    scene: "mt-[26px]", panel: "px-[18px] py-4", title: "text-[18px]", clamp: "line-clamp-2", windows: 10, windowHeight: "h-[18px]", windowsAt: "mt-6 mb-3",
    star: 26,
  },
  post: {
    root: "", lead: "text-[15px]", day: "text-[13px] px-3 py-[3px]", clock: ["text-[84px]", "text-[72px]"], moon: "h-12 w-12", gap: "gap-2", headGap: "gap-0.5", headPull: "",
    scene: "mt-5", panel: "px-3.5 py-2.5", title: "text-[16px]", clamp: "line-clamp-1", windows: 5, windowHeight: "h-[14px]", windowsAt: "mt-5 mb-3",
    star: 20,
  },
};

/**
 * Where the stars of the sky stand, in the card's own box, which is the whole of its area: fixed, and not twinkling. The lead, the pill and
 * the clock sit at the top of that box or lower, by as much as the room the card has left (6 px on the smallest screen with a title of two
 * lines, 117 px at 390 x 844, and more on a taller one), so a star is where none of them can be whatever the room is: 57% across or more,
 * to the right of the lead (which ends two fifths across, and a dot near the end of its line would read as a stop) and of the pill, and
 * above the clock (its top is never less than 81 px down, and a star at 11% of the box is above it on a taller box too), or at the right
 * edge, which the clock, five characters of it at the most, does not reach. The layer of the stars is positioned, so it paints over what
 * is not (the lead's words), and under what is and comes after it in the card (the heading, and so the clock): a star on the lead would be
 * drawn over its words, and one behind the clock would show through its 6, its 4 or its 0.
 */
const STARS = [
  "top-[14px] left-[57%]", "top-[20%] left-[95%]", "top-[36%] left-[92%]", "top-[11%] left-[76%]",
] as const;

/** Which of the city's windows are lit: the third of each row of five. */
const isLit = (index: number) => index % 5 === 2;

/** The way to the stream, in white under the lit window; on the page only. */
function WatchLink({ link }: { link: NonNullable<NightView["link"]> }) {
  return (
    <a
      href={link.href}
      target="_blank"
      rel="noopener noreferrer"
      className="-my-3 inline-flex items-center gap-1 self-center py-3 text-[14px] leading-[1.5] whitespace-nowrap text-white hover:text-[#FDE68A]"
    >
      {link.label}
      <ExternalLink size={14} strokeWidth={2.2} aria-hidden />
    </a>
  );
}

/**
 * The late night (spec §5.6, §7.7): the latest sign-off of the period, in the sky. A moon, stars and a few sparkles of the palette's accent,
 * the lead, the part of the day on a pill in the sticker yellow's outline and under it the clock in big figures (P4, P16), and under them the
 * stream in the one lit window of a city: the title in the ink on a panel of the sticker yellow, which gives a glow, then when it began, and
 * when it is also the longest stream of the period, a word that says so. Two of the city's ten windows are lit and the rest only show; the
 * glow, the windows and the sky are for the eye, and a reader of the screen has the heading, the title and the rest. On the page, and not in an
 * image, there is the way to the stream under the windows, in white. What is for the eye and out of the flow (the stars, the moon, the
 * sparkles, the glow) lets a click through (`pointer-events-none`): it is positioned, so it paints over what is not, which is the link, and
 * would take the click that is meant for it.
 *
 * The city itself is the sky's paper (globals.css, `.recap-surface-sky`, R26): two blocks that stand on the bottom edge of the page or the
 * image and run to its sides, behind the bar and the foot. A card cannot draw that: its content is cut off at the edge of its area. The card is
 * what stands on it. It takes the whole of its area (CardContent `fill`; the body of a frame is one that the card fills as it is) and puts
 * the sky at the top, the lead, the pill and the clock, and the window with its windows at the bottom, so that the window is the same height
 * over the ground, and so over the tall block that the sky draws behind it, whatever the screen or the stream is, and the room that is left
 * between them is sky.
 *
 * The title is the VTuber's own words, so it breaks between any two characters like any text, balanced by `text-pretty` and where it has to
 * (`wrap-anywhere`) for a run that cannot fit (R25); it is clamped, so it holds nothing but text, its numbers held to their units by no-break
 * spaces (glueUnits, Ruling R39), and the whole title is in `title`. The colours are the palette's roles and the fixed ones, and what is
 * shaded is white or the sticker yellow at a reduced opacity. Nothing on the card moves.
 */
export function NightCard({ view, mode }: { view: NightView; mode: CardMode }) {
  const sizes = SIZES[mode];
  const clock = view.clock.length <= 4 ? sizes.clock[0] : sizes.clock[1];
  const full = mode !== "post";
  return (
    <div data-testid="night" className={`relative flex flex-1 flex-col text-surface-fg ${sizes.gap} ${sizes.root}`}>
      <div data-testid="night-stars" aria-hidden="true" className="pointer-events-none absolute inset-0">
        {STARS.map((at) => <span key={at} className={`absolute h-[3px] w-[3px] rounded-full bg-recap-accent ${at}`} />)}
      </div>
      <svg data-testid="night-moon" aria-hidden="true" viewBox="0 0 64 64" className={`pointer-events-none absolute top-0 right-0 fill-recap-accent ${sizes.moon}`}>
        <path d="M44 8 A26 26 0 1 0 56 46 A20 20 0 1 1 44 8 Z" />
      </svg>
      <Sparkle size={sizes.star} color="accent" className="pointer-events-none absolute top-[38px] right-[110px]" />
      <Sparkle size={Math.round(sizes.star * 0.7)} color="accent" className="pointer-events-none absolute top-[28%] right-[10px]" />
      <div data-testid="night-head" className={`mt-auto flex flex-col ${sizes.gap}`}>
        <p className={`${sizes.lead} leading-[1.4] ${HEADLINE}`}><NoBreakUnits text={view.lead} /></p>
        <h2 aria-label={view.headline} className={`relative flex flex-col items-start ${sizes.headGap} ${sizes.headPull}`}>
          <span className={`${sizes.day} rounded-full border-[1.5px] border-[#FDE68A] leading-[1.35] whitespace-nowrap text-[#FDE68A]`}>{view.day}</span>
          <span className={`recap-num ${clock} leading-[0.95] tracking-[-0.03em] tabular-nums text-[#FDE68A]`}>{view.clock}</span>
        </h2>
      </div>
      <div data-testid="night-scene" className={`mt-auto flex flex-col ${sizes.gap}`}>
        <div className="relative">
          <div className={`relative mx-3.5 ${sizes.scene}`}>
            <div data-testid="night-glow" aria-hidden="true" className="pointer-events-none absolute -inset-3.5 rounded-[16px] bg-[rgba(253,230,138,0.14)]" />
            <div data-testid="night-window" className={`relative rounded-[8px] bg-[#FDE68A] text-recap-ink ${sizes.panel}`}>
              <p title={view.title} className={`${sizes.title} ${sizes.clamp} leading-[1.35] text-pretty wrap-anywhere text-recap-ink`}>{glueUnits(view.title)}</p>
              {full && (
                <p className="mt-1.5 text-[14px] leading-[1.4] text-balance text-recap-strong"><NoBreakUnits text={view.began} /></p>
              )}
              {full && view.sameAsLongest !== null && (
                <p className="mt-0.5 text-[14px] leading-[1.4] text-balance text-recap-strong"><NoBreakUnits text={view.sameAsLongest} /></p>
              )}
            </div>
          </div>
          <div data-testid="night-windows" aria-hidden="true" className={`relative ml-[38%] mr-[8%] grid grid-cols-5 gap-x-4 gap-y-3.5 ${sizes.windowsAt}`}>
            {Array.from({ length: sizes.windows }, (_, index) => (
              <span key={index} className={`${sizes.windowHeight} rounded-[3px] ${isLit(index) ? "bg-[#FDE68A]" : "bg-[rgba(255,255,255,0.08)]"}`} />
            ))}
          </div>
        </div>
        {mode === "page" && view.link && <WatchLink link={view.link} />}
      </div>
    </div>
  );
}
