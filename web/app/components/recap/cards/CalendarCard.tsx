"use client";

import { useState } from "react";
import type { CalendarDay, CalendarMonth, CalendarView, DayLevel } from "@/lib/recap/views/time";
import { NoBreakUnits } from "../NoBreakUnits";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { PANEL } from "./panel";

/** The fill of a day by its level (UI §6.4): none, then five pinks from the fewest hours to the most. */
const LEVEL_FILL: Record<DayLevel, string> = {
  0: "bg-[rgba(255,255,255,0.08)]",
  1: "bg-[#DB2777]",
  2: "bg-[#EC4899]",
  3: "bg-[#F472B6]",
  4: "bg-[#F9A8D4]",
  5: "bg-[#FCE7F3]",
};

/** What a day's number is written in, on a grid that has numbers: white on the darkest pink, the night on the lighter ones. */
const LEVEL_INK: Record<DayLevel, string> = {
  0: "text-[#CBD5E1]",
  1: "text-white",
  2: "text-[#0B0818]",
  3: "text-[#0B0818]",
  4: "text-[#0B0818]",
  5: "text-[#0B0818]",
};

/**
 * The days of a streak are outlined in 1 px of the text's own white, outside their fill, so the ring does not shrink the cell. It is
 * an outline and not a box-shadow: WebKit draws a whole share image at low resolution when anything in it has a box-shadow (the
 * review of Task 15, Ruling R40). An outline takes no room either.
 */
const STREAK_RING = "outline outline-1 outline-[#F8FAFC]";

const LEVELS: DayLevel[] = [1, 2, 3, 4, 5];

interface Sizes {
  gap: string;
  headline: string;
  sub: string;
  /** The padding of the panel, and the space between the rows of months in a year's. */
  panel: string;
  monthRows: string;
  /** The cell of a day in a year's month: square on the page and in the story, flat in a post, which has less room. */
  yearCell: string;
  /** The cell of a day in a month's grid, which has its number in it. */
  monthCell: string;
}

/**
 * The page is RecapCalendar of the design. A month's cells are about 40 px on the page, and a bit smaller in the story, whose
 * body is 312 px and not 320. A post is 190 px shorter than a story at that scale (UI §7.3), so its headline is on one line, its
 * line under the headline is gone (UI §7.4), and its panel and its cells are flat and tight.
 */
const SIZES: Record<CardMode, Sizes> = {
  page: { gap: "gap-3", headline: "text-[28px]", sub: "text-[15px]", panel: "p-3.5", monthRows: "gap-y-2.5", yearCell: "aspect-square", monthCell: "aspect-square" },
  story: { gap: "gap-3", headline: "text-[32px]", sub: "text-[14px]", panel: "p-3.5", monthRows: "gap-y-2.5", yearCell: "aspect-square", monthCell: "aspect-square" },
  post: { gap: "gap-2", headline: "text-[24px] whitespace-nowrap", sub: "", panel: "p-3", monthRows: "gap-y-2", yearCell: "h-[5px]", monthCell: "h-[22px]" },
};

type TipHandlers = { onMouseEnter?: () => void; onMouseLeave?: () => void; onClick?: () => void };

/** One day: a cell of the day's color, outlined when it is in the streak, that says its hours when it is hovered or tapped. */
function Day({ day, numbered, cell, handlers }: { day: CalendarDay; numbered: boolean; cell: string; handlers: TipHandlers }) {
  return (
    <span
      data-testid={`day-${day.date}`}
      data-level={day.level}
      data-streak={day.streak}
      className={`${cell} ${LEVEL_FILL[day.level]} ${day.streak ? STREAK_RING : ""} ${
        numbered ? `grid place-items-center rounded-[8px] text-[12px] leading-none font-bold ${LEVEL_INK[day.level]}` : "rounded-[2px]"
      }`}
      {...handlers}
    >
      {numbered ? day.day : null}
    </span>
  );
}

/** One month: its name and the sessions of the busiest one, over its weeks of seven days from Sunday, the days that are not the month's left blank. */
function Month({ month, named, cell, handlersOf }: { month: CalendarMonth; named: boolean; cell: string; handlersOf: (tip: string) => TipHandlers }) {
  return (
    <div data-testid="calendar-month" className="flex min-w-0 flex-col gap-1">
      {named && (
        <div className="flex flex-wrap items-baseline gap-x-1 text-[11px] leading-[1.3] whitespace-nowrap">
          <span data-testid="month-name" className="font-bold text-[#CBD5E1]">{month.label}</span>
          {month.badge !== null && <span className="font-black whitespace-nowrap text-[#F9A8D4]">{month.badge}</span>}
        </div>
      )}
      <div className={`grid grid-cols-7 ${named ? "gap-0.5" : "gap-1"}`}>
        {month.weeks.flat().map((day, index) =>
          day ? (
            <Day key={day.date} day={day} numbered={!named} cell={cell} handlers={handlersOf(day.tip)} />
          ) : (
            <span key={`blank-${index}`} aria-hidden="true" />
          ),
        )}
      </div>
    </div>
  );
}

/** One swatch of the legend: a day's fill, and the outline of a streak's when it is the last one. */
function Swatch({ level, streak = false }: { level: DayLevel; streak?: boolean }) {
  return <span data-level={level} className={`h-2.5 w-2.5 flex-none rounded-[2px] ${LEVEL_FILL[level]} ${streak ? `mx-px ${STREAK_RING}` : ""}`} />;
}

/**
 * The legend (UI §6.4): no stream, from fewer hours to more in five steps, and the days in a row. Each part is held whole, so
 * a narrow screen breaks the legend between its parts and never inside one. The squares are for the eye, and so is the legend.
 */
function Legend() {
  const part = "inline-flex items-center gap-1 whitespace-nowrap";
  return (
    <div data-testid="calendar-legend" aria-hidden="true" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#A5B4CB]">
      <span className={part}>
        <Swatch level={0} />
        <span>沒開台</span>
      </span>
      <span className={part}>
        <span>播得少</span>
        {LEVELS.map((level) => <Swatch key={level} level={level} />)}
        <span>播得多</span>
      </span>
      <span className={part}>
        <Swatch level={3} streak />
        <span>連續開台</span>
      </span>
    </div>
  );
}

/**
 * The calendar (UI §6.4). A year is its twelve months, four across and three down, a day to a small cell, and the busiest month
 * carries its sessions in pink. A month is one grid of days of about 40 px that have their numbers in them. A day is colored by its
 * hours, and the days of the longest streak are outlined.
 *
 * On the page a tap or a hover on a day writes its date and hours on a line above the chart. The drawing is `aria-hidden`, and
 * a year has a table of its months for a screen reader (a month has no counts of its own, so it has none: its headline and the
 * line under it are what it says). The story keeps the line under the headline, which the post (UI §7.4) leaves out.
 */
export function CalendarCard({ view, mode }: { view: CalendarView; mode: CardMode }) {
  const page = mode === "page";
  const sizes = SIZES[mode];
  const [tip, setTip] = useState<string | null>(null);
  const year = view.months.length > 1;
  const handlersOf = (text: string): TipHandlers =>
    page ? { onMouseEnter: () => setTip(text), onMouseLeave: () => setTip(null), onClick: () => setTip(text) } : {};
  return (
    <div className={`flex flex-col ${sizes.gap}`}>
      <p className="text-[13px] font-bold tracking-[0.06em] text-balance text-[#A5B4CB]">{view.label}</p>
      <h2 className={`${sizes.headline} leading-[1.25] font-black ${HEADLINE} text-[#F8FAFC]`}>
        <NoBreakUnits text={view.headline} />
      </h2>
      {mode !== "post" && view.sub !== null && (
        <p className={`${sizes.sub} leading-[1.6] text-balance text-[#CBD5E1]`}>
          <NoBreakUnits text={view.sub} />
        </p>
      )}
      {page && (
        <p data-testid="chart-tip" aria-hidden="true" className="-mb-1 min-h-[18px] text-[13px] font-bold text-balance text-[#F8FAFC]">
          {tip !== null && <NoBreakUnits text={tip} />}
        </p>
      )}
      <figure className={`m-0 rounded-[24px] ${PANEL} ${sizes.panel}`}>
        <div aria-hidden="true" className={year ? `grid grid-cols-4 gap-x-2 ${sizes.monthRows}` : undefined}>
          {view.months.map((month) => (
            <Month key={month.month} month={month} named={year} cell={year ? sizes.yearCell : sizes.monthCell} handlersOf={handlersOf} />
          ))}
        </div>
        {page && view.table && (
          <table className="sr-only">
            <caption>每個月開了幾場、播了多久</caption>
            <thead>
              <tr>
                <th scope="col">月份</th>
                <th scope="col">場數</th>
                <th scope="col">播了多久</th>
              </tr>
            </thead>
            <tbody>
              {view.table.map((row) => (
                <tr key={row.month}>
                  <th scope="row">{row.month}</th>
                  <td>{row.sessions}</td>
                  <td>{row.hours}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </figure>
      <Legend />
    </div>
  );
}
