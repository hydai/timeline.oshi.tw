"use client";

import type { BookDay, BookRow, StampBookView } from "@/lib/recap/views/time";
import { bookRowDelays, useMotionPhase } from "../motion";
import { glueUnits, NoBreakUnits } from "../NoBreakUnits";
import { Sparkle } from "../Sparkle";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { NameLead, type NameLeadSizes } from "./NameLead";
import { nameTier } from "./nameWidth";

interface Sizes {
  /** The lead (NameLead): its size for a name of up to 7 full-width characters and for a wider one, and its lines for a name beyond the longest. */
  lead: NameLeadSizes;
  /** The number of days and the unit beside it, and the space between them. */
  number: string;
  unit: string;
  numberGap: string;
  /** What the pill of the streak is set in, or null where the mode has none (a post); the room over it. */
  pill: string | null;
  pillGap: string;
  /** The room over the book, and how wide the book is. */
  bookGap: string;
  book: string;
  /**
   * The title bar, which has a least height and no height of its own, for a title of two lines grows it; the title's size for a name of up to
   * 7 wide (`full`) and for a wider one (`long`), a step smaller; the year. Then the padding of the book's body.
   */
  bar: string;
  title: Record<"full" | "long", string>;
  year: string;
  body: string;
  /**
   * The rows: the space between two, how tall each is, its columns (the month's name, then the 31 days), the space between two columns, and the
   * month's name. Then the size of a dot, the ring of the busiest day, which stands off it, and the band of the streak, which grows past its dots
   * at the sides, and above and below its row.
   */
  rowGap: string;
  row: string;
  columns: string;
  gapX: string;
  label: string;
  dot: string;
  ring: string;
  band: string;
  /** The sentences under the book, or null where the mode has none (a post); the room over the first of them. */
  lines: string | null;
  lineGap: string;
  /** The star: its size and where it stands. */
  star: number;
  starAt: string;
}

/**
 * Spec §8.3 and §12 set the sizes, the mockup (year/05-stampbook) the rest: a lead at 18 px, the number at 76 px (a year has at most 366 days, so
 * three digits), the pill at 15 px, and the book: white, a title bar of 34 px with the name at 14 px and the year at 12, and a row of 12 px for
 * each month, 3 px apart, with its name at 11 px in a column of 30 px and 31 columns of 7 px dots, 2.3 px apart, which fill the mockup's 318 px
 * inside the book. The busiest day and month are said under it at 14 px. On the page a dot is as wide as its column, up to 7 px, so a narrower
 * page, of 360 or 320 px, has smaller dots and the same rows.
 *
 * The story is the page's card in the frame's 320 px, where a column is 6 px wide. Its dots are 6 px, and not as wide as the column: the image is
 * drawn from a copy of the frame that is laid out in whole pixels, which drew dots of 6.02 px as 6 px and now and then as 7, and dots of 5.5 px
 * as 5 and 6 px in turn, so a frame's dots, and the room round its ring, are whole pixels. A post has 450 px for the frame's own parts as well as
 * the card: its number is smaller, its book is narrower, with dots of 5 px and rows of 10, and it has no pill and no sentences (spec §11: the
 * lead, the number and a smaller book).
 */
const SIZES: Record<CardMode, Sizes> = {
  page: {
    lead: { full: "text-[18px]", long: "text-[18px]", clamp: "line-clamp-2" },
    number: "text-[76px]", unit: "text-[30px]", numberGap: "gap-1.5",
    pill: "px-3 py-[5px] text-[15px] leading-[1.35]", pillGap: "mt-3.5", bookGap: "mt-4", book: "mx-0.5",
    bar: "min-h-[34px] px-3.5 py-1.5", title: { full: "text-[14px]", long: "text-[12px]" }, year: "text-[12px]", body: "px-3 pt-2.5 pb-3",
    rowGap: "gap-y-[3px]", row: "h-[12px]", columns: "grid-cols-[30px_repeat(31,minmax(0,1fr))]", gapX: "gap-x-[2.3px]", label: "text-[11px] leading-[12px]",
    dot: "w-full max-w-[7px]", ring: "-inset-[3.5px] border-2", band: "-mx-[3px] -my-px",
    lines: "text-[14px]", lineGap: "mt-3", star: 24, starAt: "top-[40px] right-[14px]",
  },
  story: {
    lead: { full: "text-[18px]", long: "text-[18px]", clamp: "line-clamp-2" },
    number: "text-[76px]", unit: "text-[30px]", numberGap: "gap-1.5",
    pill: "px-3 py-[5px] text-[15px] leading-[1.35]", pillGap: "mt-3.5", bookGap: "mt-4", book: "mx-0.5",
    bar: "min-h-[34px] px-3.5 py-1.5", title: { full: "text-[14px]", long: "text-[12px]" }, year: "text-[12px]", body: "px-3 pt-2.5 pb-3",
    rowGap: "gap-y-[3px]", row: "h-[12px]", columns: "grid-cols-[30px_repeat(31,minmax(0,1fr))]", gapX: "gap-x-[2.3px]", label: "text-[11px] leading-[12px]",
    dot: "w-[6px]", ring: "-inset-[3px] border-2", band: "-mx-[3px] -my-px",
    lines: "text-[14px]", lineGap: "mt-3", star: 24, starAt: "top-[40px] right-[14px]",
  },
  post: {
    lead: { full: "text-[15px]", long: "text-[14px]", clamp: "line-clamp-1" },
    number: "text-[60px]", unit: "text-[22px]", numberGap: "gap-1",
    pill: null, pillGap: "", bookGap: "mt-2", book: "mx-auto w-full max-w-[288px]",
    bar: "min-h-7 px-2.5 py-1", title: { full: "text-[12px]", long: "text-[11px]" }, year: "text-[10px]", body: "px-2.5 pt-1.5 pb-2",
    rowGap: "gap-y-[3px]", row: "h-[10px]", columns: "grid-cols-[26px_repeat(31,minmax(0,1fr))]", gapX: "gap-x-[2px]", label: "text-[10px] leading-[10px]",
    dot: "w-[5px]", ring: "-inset-[3px] border-2", band: "-mx-[2.5px] -my-px",
    lines: null, lineGap: "", star: 20, starAt: "top-[26px] right-[10px]",
  },
};

/** A run of the streak in one row: its first and last day, and their places in the row (from 0). */
interface Run {
  from: string;
  to: string;
  start: number;
  end: number;
}

/** The days of a row that are in the streak, as the runs they come in: a streak is days in a row, so a month has one run of it at most. */
function runsOf(days: BookDay[]): Run[] {
  const runs: Run[] = [];
  days.forEach((day, index) => {
    if (!day.streak) return;
    const last = runs.at(-1);
    if (last && last.end === index - 1) {
      last.to = day.date;
      last.end = index;
    } else {
      runs.push({ from: day.date, to: day.date, start: index, end: index });
    }
  });
  return runs;
}

/**
 * One day: a round dot of the palette's bar colour when it was streamed, and of its pale dots when it was not, in the middle of the column of its
 * date (the 1st in the second, after the month's name). The bar and not the base: the base is the 推し色 and is held to no contrast on white, and
 * a light one read as the pale dots beside it (1.2:1), where the bar is held to 3:1 on white (palette.ts), as on the rhythm card's white panel.
 * It lands with its row when the card plays (`recap-stamp`, with the row's delay), and the busiest one has the amber ring inside it, so that the
 * ring lands with it. Every dot lies above the band (`z-10`).
 */
function Dot({ day, column, sizes, delay }: { day: BookDay; column: number; sizes: Sizes; delay: number }) {
  return (
    <span
      data-testid={`day-${day.date}`}
      data-stamped={day.stamped}
      data-streak={day.streak}
      data-busiest={day.busiest}
      style={{ gridColumn: String(column), animationDelay: `${delay}ms` }}
      className={`recap-stamp relative z-10 aspect-square ${sizes.dot} justify-self-center rounded-full ${day.stamped ? "bg-recap-bar" : "bg-[var(--recap-light-dots)]"}`}
    >
      {day.busiest && <span data-testid="busiest-ring" aria-hidden="true" className={`absolute rounded-full border-[#F59E0B] ${sizes.ring}`} />}
    </span>
  );
}

/**
 * One month, a row: its name, and a dot for each day that is covered, in the column of its date, so that a day before the channel's coverage
 * leaves its place empty and the days after it stand under their dates. Under the dots, the band of the streak where the streak runs through
 * the month: a grid of its own over the same columns, so that it takes the columns of its days without a measure, and grows past them
 * (`sizes.band`), the mockup's pill round the dots.
 */
function Row({ row, sizes, delay }: { row: BookRow; sizes: Sizes; delay: number }) {
  const runs = runsOf(row.days);
  return (
    <div data-testid="book-row" className={`relative grid ${sizes.columns} ${sizes.gapX} ${sizes.row} items-center`}>
      <span data-testid="book-label" className={`recap-num-label ${sizes.label} whitespace-nowrap text-recap-strong`}>
        {row.label}
      </span>
      {row.days.map((day, index) => (day.covered ? <Dot key={day.date} day={day} column={index + 2} sizes={sizes} delay={delay} /> : null))}
      {runs.length > 0 && (
        <div aria-hidden="true" className={`pointer-events-none absolute inset-0 z-0 grid ${sizes.columns} ${sizes.gapX} grid-rows-1`}>
          {runs.map((run) => (
            <span
              key={run.from}
              data-testid="book-band"
              data-from={run.from}
              data-to={run.to}
              style={{ gridColumn: `${run.start + 2} / ${run.end + 3}` }}
              className={`${sizes.band} rounded-full bg-recap-accent`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The stamp book of a year (spec §8.3): the lead and the number of days streamed, the longest streak on a pill of the accent, and the collector's
 * book itself: a title bar in the base colour, and a row for each month, a dot of the bar colour on each day that was streamed and one of the pale
 * dots on each that was not, the longest streak banded in the accent, and an amber ring round the busiest day. A day before the channel's coverage has
 * no dot. Under the book, the busiest day with the same ring, then the busiest month, and Twitch's late start where the busiest month may
 * owe its lead to it. The book says no more than that, and it does not draw how long a day ran: each month's streams and hours are in the table
 * for a screen reader (§13).
 *
 * On the page the dots land a row at a time when the card comes into view (spec §10, motion.ts): a month to a row, 60 ms after the row before,
 * all done within 900 ms. The motion is the card's: its root holds the ref that watches it and the phase in `data-motion`, and a share frame draws
 * its own copy of the card, with its own `still` phase, outside this one's subtree, so every dot is there in an image.
 *
 * The lead and the title bar carry the VTuber's name, as the month's stamp card does (NameLead): every name that is published is set
 * whole, a wider one a step smaller, and the title takes a second line, balanced, where the first is not enough, which makes the bar taller. Only
 * a name beyond the longest is cut, with the whole of it in `title`, the cut text holding nothing but text.
 *
 * An image carries facts, not explanations, so the Twitch note is on the page alone; a post has the lead, the number and a smaller book, and
 * none of the sentences or the pill (spec §11). The book is one picture to a screen reader (`role="img"`, labelled with the headline), and its table
 * sits beside it: the children of an image are not read. The colours are the palette's roles, through the surface's own tokens, but the amber
 * ring, which is the same in every palette; the star is the mockup's gold one, since this card lies on the light surface.
 */
export function StampBookCard({ view, mode }: { view: StampBookView; mode: CardMode }) {
  const page = mode === "page";
  const [ref, phase] = useMotionPhase<HTMLDivElement>(page);
  const sizes = SIZES[mode];
  const tier = nameTier(view.name);
  const fit = tier === "full" ? "full" : "long";
  const delays = bookRowDelays(view.rows.length);
  const { lines } = sizes;
  // The note on Twitch's start explains a number, and an image carries facts alone.
  const twitchNote = page ? view.twitchNote : null;
  return (
    <div ref={ref} data-testid="stampbook" data-motion={phase} className="relative flex flex-col text-surface-fg">
      <NameLead text={view.lead} name={view.name} sizes={sizes.lead} testid="book-lead" />
      <h2 aria-label={view.headline} className={`flex items-baseline ${sizes.numberGap}`}>
        <span className={`recap-num ${sizes.number} leading-none tracking-[-0.03em] tabular-nums text-recap-strong`}>{view.days}</span>
        <span className={`${sizes.unit} leading-[1.2] whitespace-nowrap`}>{view.unit}</span>
      </h2>
      {sizes.pill !== null && view.streak !== null && (
        <p
          data-testid="book-streak"
          className={`${sizes.pillGap} w-fit max-w-full self-start -rotate-2 rounded-full bg-recap-accent ${sizes.pill} text-balance break-keep text-recap-ink`}
        >
          <NoBreakUnits text={view.streak} />
        </p>
      )}
      <div
        data-testid="book"
        role="img"
        aria-label={view.ariaLabel}
        className={`${sizes.bookGap} ${sizes.book} overflow-hidden rounded-[18px] border-2 border-recap-line bg-white`}
      >
        <div data-testid="book-bar" className={`flex items-center justify-between gap-3 bg-recap-base text-recap-on-base ${sizes.bar}`}>
          <span title={view.title} className={`min-w-0 ${sizes.title[fit]} leading-[1.25] ${HEADLINE}${tier === "beyond" ? " line-clamp-2" : ""}`}>
            {glueUnits(view.title)}
          </span>
          <span className={`recap-num-label flex-none ${sizes.year} leading-none tracking-[0.08em] whitespace-nowrap`}>{view.stamp}</span>
        </div>
        <div className={`flex flex-col ${sizes.rowGap} ${sizes.body}`}>
          {view.rows.map((row, index) => (
            <Row key={row.month} row={row} sizes={sizes} delay={delays[index] ?? 0} />
          ))}
        </div>
      </div>
      {page && view.table.length > 0 && (
        // A table cannot shrink to the 1 px that `sr-only` asks of it, and this card's root is positioned (the star is placed on it), so the table's
        // own size would count toward the area that scrolls the card: a card that fits would scroll. A block around it is held to 1 px, and clips it.
        // The table is the months' numbers (`byMonth`), which the Worker writes for a year and leaves null for a month. A calendar without them has no
        // table: no caption over no rows.
        <div className="sr-only">
          <table>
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
        </div>
      )}
      {lines !== null && view.busiest !== null && (
        <p data-testid="book-busiest" className={`${sizes.lineGap} flex items-center gap-2 ${lines} leading-[1.4]`}>
          <span data-testid="busiest-mark" aria-hidden="true" className="h-[14px] w-[14px] flex-none rounded-full border-[2.5px] border-[#F59E0B]" />
          <span className="text-balance break-keep">
            <NoBreakUnits text={view.busiest} />
          </span>
        </p>
      )}
      {lines !== null && view.month !== null && (
        <p className={`${view.busiest !== null ? "mt-2" : sizes.lineGap} ${lines} leading-[1.6] text-balance break-keep text-recap-strong`}>
          <NoBreakUnits text={view.month} />
        </p>
      )}
      {lines !== null && twitchNote !== null && (
        <p className={`${lines} leading-[1.6] text-balance break-keep text-recap-strong`}>
          <NoBreakUnits text={twitchNote} />
        </p>
      )}
      <Sparkle size={sizes.star} color="gold" className={`absolute ${sizes.starAt}`} />
    </div>
  );
}
