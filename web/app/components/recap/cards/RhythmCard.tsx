"use client";

import { useState, type CSSProperties, type HTMLAttributes, type KeyboardEvent } from "react";
import type { RhythmView } from "@/lib/recap/views/time";
import { NoBreakUnits } from "../NoBreakUnits";
import type { CardMode } from "./CardBody";
import { PANEL } from "./panel";

interface Sizes {
  gap: string;
  headline: string;
  weekday: string;
  /** The chart's height, with the 24 px at its top that the label of the busiest hour has to itself. */
  chart: string;
}

/**
 * The page is RecapRhythm of the design (the headline 30 px, the chart 130 px). The story's headline is the big one of an image,
 * which UI §7.4 sets on two lines: at 40 px, the top of the headline sizes (UI §11), 「最常在晚上 9 點開台」 is 364 px, so it takes
 * two lines in a 312 px body however the hour is worded, and the longest wording, 「最常在半夜 12 點半開台」, still fits in two.
 * The post's stays on one line (UI §7.4), at the size where that longest wording fits 312 px with room to spare, and its chart is
 * shorter, as a post is.
 *
 * The headline of each of the three cards of this task is `break-keep`: it breaks at a space or after a punctuation mark, never
 * between two characters. Balance alone broke 「最常在晚上 9 點開台」 as 「最常在晚」 and 「上 9 點開台」, which cuts 「晚上」 in
 * two. The price is that a run of characters with no space in it never breaks, so the longest run of a headline (eight characters,
 * 「這一年最拚的時候」 of the records card) has to fit the narrowest body at its size, as it does at every size below.
 *
 * The story is 38 px in its frame, whose body is 320 px. The wording for starts that are scattered has one character, 「播」, where the
 * other has 「開台」, and 「最常在晚上 8 點播」 is 324 px at 40: 4 px more than the body, which Chromium wraps and WebKit leaves on one
 * line, out past the edge. At 38 it is 308 and is one line in both, and 「開台」 (346 px) and the longest hour take two as before.
 */
const SIZES: Record<CardMode, Sizes> = {
  page: { gap: "gap-3.5", headline: "text-[30px]", weekday: "text-[15px]", chart: "h-[130px]" },
  story: { gap: "gap-3", headline: "text-[38px]", weekday: "text-[15px]", chart: "h-[124px]" },
  post: { gap: "gap-2.5", headline: "text-[26px] whitespace-nowrap", weekday: "text-[14px]", chart: "h-[100px]" },
};

const HOURS = 24;

/** The hours the axis names: the day's start, each quarter of it and its end. */
const TICKS = [0, 6, 12, 18, 24] as const;

/** What the chart shows. The note on the page goes on to tell the reader what a tap on a bar does, and an image has no tap. */
const CAPTION = "每個小時播了多久（台北時間）";
const CAPTION_HINT = "，點長條看數字";

/** What a screen reader says of the chart, which the keyboard can focus: the table after it has every hour, and the drawing stays hidden from it. */
const CHART_LABEL = "每個小時播了多久的長條圖，數字列在後面的表格";

/** A share of the chart's width, as a CSS percentage that is exact to the hundredth. */
const percent = (fraction: number): string => `${Math.round(fraction * 10000) / 100}%`;

/**
 * Where the label of the busiest hour sits over the chart. It is centered on its bar, but about 100 px wide, so over one of the
 * first four hours or the last four it would stick out of the panel. There it is held to the nearer end of the chart instead.
 */
function labelPlacement(hour: number): { className: string; style: CSSProperties | undefined } {
  if (hour <= 3) return { className: "left-0", style: undefined };
  if (hour >= HOURS - 4) return { className: "right-0", style: undefined };
  return { className: "-translate-x-1/2", style: { left: percent((hour + 0.5) / HOURS) } };
}

/** An axis label is centered under its hour, but the first starts at the chart's left edge and the last ends at its right edge. */
const tickShift = (hour: number): string => (hour === 0 ? "" : hour === HOURS ? "-translate-x-full" : "-translate-x-1/2");

/**
 * The rhythm (UI §6.3): the hour the VTuber most often goes live as the headline, the weekday with the most streams, and a bar
 * for each hour of the day with the minutes streamed at it. The hours that have none are not drawn, and their place stays empty.
 *
 * On the page a tap or a hover on a bar writes its number on a line above the chart. The keyboard has the same line: the chart
 * takes the focus once, shows the busiest hour, or the bar tapped last, and the left and right keys walk the drawn bars (the deck
 * keeps the other keys). The drawing is `aria-hidden`, and a table for a screen reader has the same numbers, which are the view's
 * own. The story and the post (UI §7.4) draw the same chart without the line, the table, the hint to tap and the focus, and the
 * post with a shorter chart and a headline of one line.
 */
export function RhythmCard({ view, mode }: { view: RhythmView; mode: CardMode }) {
  const page = mode === "page";
  const sizes = SIZES[mode];
  const [tip, setTip] = useState<string | null>(null);
  const busiest = Math.max(0, ...view.bars.map((bar) => bar.minutes));
  const placement = labelPlacement(view.peakHour);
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
    <div className={`flex flex-col ${sizes.gap}`}>
      <p className="text-[13px] font-bold tracking-[0.06em] text-balance text-[#A5B4CB]">{view.label}</p>
      <h2 className={`${sizes.headline} leading-[1.25] font-black text-balance break-keep text-[#F8FAFC]`}>
        <NoBreakUnits text={view.headline} />
      </h2>
      {view.weekday !== null && (
        <p className={`${sizes.weekday} leading-[1.5] font-semibold text-balance text-[#CBD5E1]`}>
          <NoBreakUnits text={view.weekday} />
        </p>
      )}
      {page && (
        <p data-testid="chart-tip" aria-hidden="true" className="-mb-1 min-h-[18px] text-[13px] font-bold text-balance text-[#F8FAFC]">
          {tip !== null && <NoBreakUnits text={tip} />}
        </p>
      )}
      <figure className={`m-0 flex flex-col gap-2 rounded-[24px] ${PANEL} px-4 pt-3.5 pb-3`}>
        <div data-testid="rhythm-chart" className={`relative ${sizes.chart} pt-6`} {...keys}>
          <span
            data-testid="peak-label"
            style={placement.style}
            className={`absolute top-0 ${placement.className} text-[12px] font-bold whitespace-nowrap text-[#F8FAFC]`}
          >
            <NoBreakUnits text={view.peakNote} />
          </span>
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
                  <span className="block min-h-[2px] w-full rounded-t-[4px] bg-[#F472B6]" style={{ height: percent(bar.minutes / busiest) }} />
                </div>
              ) : null,
            )}
          </div>
        </div>
        <div data-testid="rhythm-axis" aria-hidden="true" className="relative h-[18px] border-t border-[rgba(255,255,255,0.16)]">
          {TICKS.map((hour) => (
            <span
              key={hour}
              data-tick
              style={{ left: percent(hour / HOURS) }}
              className={`absolute top-[5px] ${tickShift(hour)} text-[11.5px] leading-none whitespace-nowrap text-[#CBD5E1]`}
            >
              {`${hour}:00`}
            </span>
          ))}
        </div>
        <figcaption className="text-[12px] text-balance text-[#CBD5E1]">
          {CAPTION}
          {page && CAPTION_HINT}
        </figcaption>
        {page && (
          <table className="sr-only">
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
        )}
      </figure>
    </div>
  );
}
