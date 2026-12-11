"use client";

import { useState, type CSSProperties, type HTMLAttributes, type KeyboardEvent } from "react";
import type { RhythmView } from "@/lib/recap/views/time";
import { glueUnits, NoBreakUnits } from "../NoBreakUnits";
import { Sparkle } from "../Sparkle";
import { AlarmClock } from "./AlarmClock";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { nameTier } from "./nameWidth";

interface Sizes {
  /** The lead for a name of up to 7 full-width characters (nameTier), and for a wider one. */
  lead: { full: string; long: string };
  /** The time that the card sets large. */
  big: string;
  /** The clock's box and the room over it; the moon or the sun beside the clock, its box and where it stands off the clock's corner; the star. */
  clock: string;
  clockAt: string;
  sky: string;
  star: number;
  starAt: string;
  /** The room over the panel, its padding, and the chart's height. */
  panelAt: string;
  panel: string;
  chart: string;
  /** The weekday sentence, or null where the mode has none (a post). */
  weekday: string | null;
  /** For a name beyond the longest that is published (nameTier): the lines the lead is cut to, and the room over the clock and over the panel. */
  beyond: { clamp: string; clockAt: string; panelAt: string };
}

/**
 * Spec §12 sets the sizes, the mockup (year/04-rhythm) the rest: a lead at 18 px, the time at 40 px, the clock at 132 by 140 with the moon
 * 7 px off its right side, the white panel with the note at 13 px, a chart of 80 px and its axis and caption at 12, and the weekday sentence at
 * 15. The story is the page's card as it is, without the line for a tapped bar. A post has 450 px for the frame's own parts as well as the card,
 * so it has what spec §11 gives it: the time on one line at 30 px, the clock at 96 px, a chart of 56 px and no weekday sentence.
 *
 * A post sets the lead of a name wider than 7 full-width characters (nameTier) a step smaller, 14 px for 15, as the cover steps such a name. At
 * 15 px the lead of NAME_22, the shape of the longest name that is published, is 321 px on one line where a post has 320: it took a second line,
 * which ran the card 8.1 px past the body. At 14 px every name up to the longest that is published fits one line, one of 15 full-width
 * characters as well (318 px), for 14.3 px to spare (measured in Chromium). A name beyond the longest cuts the lead, as release 1 cuts such a
 * name: to two lines on the page and in a story, which have the room for both, and to one in a post. A post's frame gives such a name a
 * second line as well, which leaves the body 328.7 px where a published name leaves it 346.2, and the card is 331.9 px tall with a lead of one
 * line at 14 px. So the clock comes 6 px closer to the time and the panel 4 px closer to the clock, for 6.8 px to spare, and neither of them is
 * any smaller; without that, the card is 3.2 px over.
 */
const SIZES: Record<CardMode, Sizes> = {
  page: {
    lead: { full: "text-[18px]", long: "text-[18px]" }, big: "text-[40px]",
    clock: "h-[140px] w-[132px]", clockAt: "mt-3", sky: "top-[10px] -right-[37px] h-[30px] w-[30px]", star: 22, starAt: "top-[84px] -left-[73px]",
    panelAt: "mt-1", panel: "px-3.5 py-3", chart: "h-[80px]", weekday: "mt-3 text-[15px]",
    beyond: { clamp: "line-clamp-2", clockAt: "mt-3", panelAt: "mt-1" },
  },
  story: {
    lead: { full: "text-[18px]", long: "text-[18px]" }, big: "text-[40px]",
    clock: "h-[140px] w-[132px]", clockAt: "mt-3", sky: "top-[10px] -right-[37px] h-[30px] w-[30px]", star: 22, starAt: "top-[84px] -left-[73px]",
    panelAt: "mt-3.5", panel: "px-3.5 py-3", chart: "h-[80px]", weekday: "mt-3 text-[15px]",
    beyond: { clamp: "line-clamp-2", clockAt: "mt-3", panelAt: "mt-3.5" },
  },
  post: {
    lead: { full: "text-[15px]", long: "text-[14px]" }, big: "text-[30px] whitespace-nowrap",
    clock: "h-[102px] w-[96px]", clockAt: "mt-2", sky: "top-[7px] -right-[27px] h-[22px] w-[22px]", star: 16, starAt: "top-[61px] -left-[53px]",
    panelAt: "mt-2.5", panel: "px-3 py-2.5", chart: "h-[56px]", weekday: null,
    beyond: { clamp: "line-clamp-1", clockAt: "mt-0.5", panelAt: "mt-1.5" },
  },
};

const HOURS = 24;

/** The hours the axis names: the day's start, each quarter of it and its end. */
const TICKS = [0, 6, 12, 18, 24] as const;

/** What a screen reader says of the chart, which the keyboard can focus: the table after it has every hour, and the drawing stays hidden from it. */
const CHART_LABEL = "每個小時播了多久的長條圖，數字列在後面的表格";

/** How the sun's eight rays are turned about its centre, in degrees. */
const RAYS = [0, 45, 90, 135, 180, 225, 270, 315] as const;

/**
 * How many hours at each end of the chart hold the note to that end. The note is about 120 px wide at its longest (「晚上 10 點播最多」), and the
 * chart is 248 px wide at its narrowest (a page 320 px wide), so the note centred over a bar of the first six hours or the last six would stick out
 * of the panel there; held to the nearer end, it is still over its bar.
 */
const HELD_HOURS = 6;

/** A share of the chart's width, as a CSS percentage that is exact to the hundredth. */
const percent = (fraction: number): string => `${Math.round(fraction * 10000) / 100}%`;

/** Where the note of the busiest hour sits over the chart: centred over its bar, or held to the nearer end of the chart near either end. */
function notePlacement(hour: number): { className: string; style: CSSProperties | undefined } {
  if (hour < HELD_HOURS) return { className: "left-0", style: undefined };
  if (hour >= HOURS - HELD_HOURS) return { className: "right-0", style: undefined };
  return { className: "-translate-x-1/2", style: { left: percent((hour + 0.5) / HOURS) } };
}

/** An axis label is centered under its hour, but the first starts at the chart's left edge and the last ends at its right edge. */
const tickShift = (hour: number): string => (hour === 0 ? "" : hour === HOURS ? "-translate-x-full" : "-translate-x-1/2");

/** The moon beside the clock at night, in the sticker yellow, which is the mockup's. */
function Moon({ className }: { className: string }) {
  return (
    <svg data-testid="rhythm-moon" aria-hidden="true" viewBox="0 0 24 24" className={`pointer-events-none absolute fill-[#FDE68A] ${className}`}>
      <path d="M15 2 A10 10 0 1 0 22 16 A8 8 0 0 1 15 2 Z" />
    </svg>
  );
}

/** The sun beside the clock by day, in the gold: a disc and eight rays round it. */
function Sun({ className }: { className: string }) {
  return (
    <svg data-testid="rhythm-sun" aria-hidden="true" viewBox="0 0 24 24" className={`pointer-events-none absolute fill-[#FBBF24] ${className}`}>
      <circle cx={12} cy={12} r={5} />
      {RAYS.map((turn) => (
        <rect key={turn} x={11} y={0.5} width={2} height={4.5} rx={1} transform={`rotate(${turn} 12 12)`} />
      ))}
    </svg>
  );
}

/**
 * The rhythm (spec §8.2): a lead that says who, the time the VTuber most often goes live set large (or the busiest hour, when the starts are
 * too scattered), an alarm clock whose hands show that time, with a moon beside it from 18:00 until 05:00 and a sun the rest of the day, and a
 * white panel with a bar for each hour of the day and the minutes streamed at it. The bars grow from one baseline, the busiest in the ink under
 * a note of the ink that names it, the rest in the palette's bar colour (§13), and an hour with no minutes is not drawn: its place stays empty.
 * Under the panel is the weekday with the most streams.
 *
 * On the page a tap or a hover on a bar writes its number on a line above the panel (UI §6.3), which keeps its place while it is empty. The
 * keyboard has the same line: the chart takes the focus once, shows the busiest hour, or the bar tapped last, and the left and right keys walk
 * the drawn bars (the deck keeps the other keys). The drawing is `aria-hidden`, and a table for a screen reader has the same numbers, which are
 * the view's own: it is in a block that `sr-only` holds to 1 px, which a table cannot be. The story and the post (spec §11) draw the card
 * without the line, the table, the hint to tap and the focus, and the post with the time on one line, a smaller clock, a shorter chart and no
 * weekday sentence.
 *
 * The lead carries the VTuber's name and the time is a headline, so both break as a headline does (HEADLINE): only between words, balanced. The
 * lead is whole for every name that is published, up to the longest (R19); a name beyond that cuts it (SIZES), and the cut lead is nothing but
 * text, since an image draws the 「…」 of a clamp only on an element with no element inside it (R39), with its numbers held to their units in the
 * text itself (glueUnits) and the whole of it in `title`. The heading is named by the headline, the sentence that a share says. The colours are
 * the palette's roles, through the surface's own tokens, and the fixed ones: the sticker yellow of the bells and the moon, the gold of the sun,
 * and white. What is only for the eye and out of the flow (the moon, the sun and the star) lets a click through. Nothing on the card moves.
 */
export function RhythmCard({ view, mode }: { view: RhythmView; mode: CardMode }) {
  const page = mode === "page";
  const sizes = SIZES[mode];
  const tier = nameTier(view.name);
  const lead = sizes.lead[tier === "full" ? "full" : "long"];
  const beyond = tier === "beyond";
  const clockAt = beyond ? sizes.beyond.clockAt : sizes.clockAt;
  const panelAt = beyond ? sizes.beyond.panelAt : sizes.panelAt;
  const [tip, setTip] = useState<string | null>(null);
  const busiest = Math.max(0, ...view.bars.map((bar) => bar.minutes));
  const placement = notePlacement(view.peakHour);
  const drawn = view.bars.filter((bar) => bar.minutes > 0);
  // The bar the keys go on from: the busiest, until a key or a tap picks another.
  const [active, setActive] = useState(view.peakHour);
  const show = (hour: number) => {
    const bar = drawn.find((candidate) => candidate.hour === hour) ?? drawn[0];
    if (!bar) return;
    setActive(bar.hour);
    setTip(bar.tip);
  };
  const keys: HTMLAttributes<HTMLDivElement> = page && drawn.length > 0
    ? {
        tabIndex: 0,
        role: "group",
        "aria-label": CHART_LABEL,
        onFocus: () => show(active),
        onBlur: () => setTip(null),
        onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
          const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
          if (step === 0) return;
          event.preventDefault();
          const at = drawn.findIndex((bar) => bar.hour === active);
          show(drawn[Math.min(drawn.length - 1, Math.max(0, at + step))]!.hour);
        },
      }
    : {};
  return (
    <div data-testid="rhythm" className="flex flex-col text-surface-fg">
      {beyond ? (
        <p data-testid="rhythm-lead" title={view.lead} className={`${lead} leading-[1.4] ${HEADLINE} ${sizes.beyond.clamp}`}>
          {glueUnits(view.lead)}
        </p>
      ) : (
        <p data-testid="rhythm-lead" className={`${lead} leading-[1.4] ${HEADLINE}`}><NoBreakUnits text={view.lead} /></p>
      )}
      <h2 aria-label={view.headline} className={`${sizes.big} leading-[1.25] ${HEADLINE}`}><NoBreakUnits text={view.big} /></h2>
      <div className={`relative mx-auto w-fit ${clockAt}`}>
        <AlarmClock hour={view.clock.hour} minute={view.clock.minute} ariaLabel={view.clock.ariaLabel} className={`block ${sizes.clock}`} />
        {view.clock.night ? <Moon className={sizes.sky} /> : <Sun className={sizes.sky} />}
        <Sparkle size={sizes.star} color="white" className={`absolute ${sizes.starAt}`} />
      </div>
      {page && (
        <p data-testid="chart-tip" aria-hidden="true" className="mt-2 min-h-[18px] text-[13px] leading-[18px] text-balance">
          {tip !== null && <NoBreakUnits text={tip} />}
        </p>
      )}
      <figure data-testid="rhythm-panel" className={`${panelAt} rounded-[18px] border-2 border-recap-line bg-white ${sizes.panel} text-recap-ink`}>
        <div className="relative h-6">
          <span
            data-testid="peak-label"
            style={placement.style}
            className={`absolute top-0 ${placement.className} rounded-full bg-recap-ink px-2.5 py-0.5 text-[13px] leading-5 whitespace-nowrap text-white`}
          >
            <NoBreakUnits text={view.peakNote} />
          </span>
        </div>
        <div data-testid="rhythm-chart" className={`relative mt-2 ${sizes.chart} border-b-[1.5px] border-recap-line`} {...keys}>
          <div aria-hidden="true" className="grid h-full grid-cols-[repeat(24,minmax(0,1fr))] items-end gap-x-0.5">
            {view.bars.map((bar) =>
              bar.minutes > 0 ? (
                <div
                  key={bar.hour}
                  data-testid={`hour-bar-${bar.hour}`}
                  style={{ gridColumn: String(bar.hour + 1) }}
                  className="flex h-full items-end"
                  onMouseEnter={page ? () => setTip(bar.tip) : undefined}
                  onMouseLeave={page ? () => setTip(null) : undefined}
                  onClick={page ? () => show(bar.hour) : undefined}
                >
                  <span
                    className={`block min-h-[2px] w-full rounded-t-[4px] ${bar.hour === view.peakHour ? "bg-recap-ink" : "bg-recap-bar"}`}
                    style={{ height: percent(bar.minutes / busiest) }}
                  />
                </div>
              ) : null,
            )}
          </div>
        </div>
        <div data-testid="rhythm-axis" aria-hidden="true" className="relative mt-1 h-4">
          {TICKS.map((hour) => (
            <span
              key={hour}
              data-tick
              style={{ left: percent(hour / HOURS) }}
              className={`recap-num-label absolute top-0 ${tickShift(hour)} text-[12px] leading-4 whitespace-nowrap text-recap-strong`}
            >
              {hour}
            </span>
          ))}
        </div>
        {page && (
          // A table cannot shrink to the 1 px that `sr-only` asks of it, and its own size would count toward the area that scrolls the card: a
          // block around it is held to 1 px, and clips it.
          <div className="sr-only">
            <table>
              <caption>每個小時播了多久</caption>
              <thead>
                <tr>
                  <th scope="col">整點</th>
                  <th scope="col">播了多久</th>
                </tr>
              </thead>
              <tbody>
                {view.table.map((row) => (
                  <tr key={row.hour}>
                    <th scope="row">{row.hour}</th>
                    <td>{row.hours}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <figcaption className="mt-1.5 text-[12px] leading-[1.4] text-balance break-keep text-recap-strong">
          {view.caption}
          {page && view.hint}
        </figcaption>
      </figure>
      {sizes.weekday !== null && view.weekday !== null && (
        <p className={`${sizes.weekday} leading-[1.5] text-balance break-keep`}><NoBreakUnits text={view.weekday} /></p>
      )}
    </div>
  );
}
