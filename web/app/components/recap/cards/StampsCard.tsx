"use client";

import type { StampDay, StampsView } from "@/lib/recap/views/time";
import { stampDelays, useMotionPhase } from "../motion";
import { glueUnits, NoBreakUnits } from "../NoBreakUnits";
import { Sparkle } from "../Sparkle";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { heldName, nameTier } from "./nameWidth";

interface Sizes {
  lead: string;
  /** The number of days and the unit beside it, and the space between them. */
  number: string;
  unit: string;
  numberGap: string;
  /** What the pill of the streak is set in, or null where the mode has none (a post). */
  pill: string | null;
  /** The room over the pill, over the card and over the last sentence. */
  pillGap: string;
  cardGap: string;
  lineGap: string;
  /** How wide the card grows for a month of up to five rows and for one of six: its cells are square, so its height follows its width. */
  card: string;
  cardTall: string;
  /**
   * The title bar, which has a least height and no height of its own, for a title of two lines grows it; the title's size for a name of up to
   * 7 wide (`full`) and for a wider one (`long`), a step smaller; the date. Then the padding of the body, the weekdays over the days, and the
   * space between the days.
   */
  bar: string;
  title: Record<"full" | "long", string>;
  date: string;
  body: string;
  weekdays: string;
  gapX: string;
  gapY: string;
  /**
   * How far the band of the streak grows past its days: 4 px at the sides, which frames them, and so little above and below that the gap
   * between two rows (`gapY`) leaves 2 px between the bands of two rows: a streak of several rows is a band to each, and not one block.
   */
  band: string;
  /** A stamped day's number, a plain day's number, and the ring round the busiest day. */
  stamp: string;
  plain: string;
  ring: string;
  /** The last sentence, and the star: its size and where it stands. */
  line: string;
  star: number;
  starAt: string;
}

/**
 * Spec §12 sets the sizes, the mockup (month/04-stamps) the rest: a lead at 18 px, the number at 76 px (a month has at most 31 days, so
 * two digits), 15 px for the pill and the last sentence, 12 to 14 px for the card's own words. The page and the story are the same card, for
 * 350 px of width hold the mockup's 324 px card and the frame's 320 px hold it a little narrower. A post has 450 px for the frame's own parts
 * as well as the card: its number is smaller and its card is cut down to cells of 28 px, and it has no pill and no last sentence (spec §11:
 * the lead, the number and a smaller card).
 *
 * A month of six rows (one that starts on a Saturday, or on a Friday with 31 days) has a narrower card, and so smaller cells: a story is a
 * picture of fixed size, and a sixth row of cells of 38 px would have been 40 px more than its 640 px have room for.
 */
const SIZES: Record<CardMode, Sizes> = {
  page: {
    lead: "text-[18px]", number: "text-[76px]", unit: "text-[30px]", numberGap: "gap-1.5",
    pill: "px-3 py-[5px] text-[15px] leading-[1.35]", pillGap: "mt-3.5", cardGap: "mt-4", lineGap: "mt-4",
    card: "max-w-[324px]", cardTall: "max-w-[268px]",
    bar: "min-h-9 px-3.5 py-1.5", title: { full: "text-[14px]", long: "text-[12px]" }, date: "text-[12px]", body: "px-3 pt-2.5 pb-3",
    weekdays: "mb-1.5 text-[12px] leading-4",
    gapX: "gap-x-[5px]", gapY: "gap-y-1.5", band: "-mx-1 -my-0.5", stamp: "text-[15px]", plain: "text-[14px]", ring: "-inset-[5.5px] border-[2.5px]",
    line: "text-[15px]", star: 24, starAt: "top-[38px] right-[16px]",
  },
  story: {
    lead: "text-[18px]", number: "text-[76px]", unit: "text-[30px]", numberGap: "gap-1.5",
    pill: "px-3 py-[5px] text-[15px] leading-[1.35]", pillGap: "mt-3.5", cardGap: "mt-4", lineGap: "mt-4",
    card: "max-w-[324px]", cardTall: "max-w-[268px]",
    bar: "min-h-9 px-3.5 py-1.5", title: { full: "text-[14px]", long: "text-[12px]" }, date: "text-[12px]", body: "px-3 pt-2.5 pb-3",
    weekdays: "mb-1.5 text-[12px] leading-4",
    gapX: "gap-x-[5px]", gapY: "gap-y-1.5", band: "-mx-1 -my-0.5", stamp: "text-[15px]", plain: "text-[14px]", ring: "-inset-[5.5px] border-[2.5px]",
    line: "text-[15px]", star: 24, starAt: "top-[38px] right-[16px]",
  },
  post: {
    lead: "text-[15px]", number: "text-[60px]", unit: "text-[22px]", numberGap: "gap-1",
    pill: null, pillGap: "", cardGap: "mt-2", lineGap: "",
    card: "max-w-[244px]", cardTall: "max-w-[216px]",
    bar: "min-h-7 px-2.5 py-1", title: { full: "text-[12px]", long: "text-[11px]" }, date: "text-[10px]", body: "px-2.5 pt-1.5 pb-2",
    weekdays: "mb-[3px] text-[10px] leading-[14px]",
    gapX: "gap-x-1", gapY: "gap-y-1", band: "-mx-1 -my-px", stamp: "text-[13px]", plain: "text-[12px]", ring: "-inset-1 border-2",
    line: "text-[15px]", star: 20, starAt: "top-[26px] right-[12px]",
  },
};

/** The weekdays over the columns, from Sunday: the card's weeks start there, as the calendar's do. */
const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"] as const;

/**
 * How far each stamp is tilted, in degrees, in the order of the stamps, over and over: a stamp is pressed by hand and none is straight. The
 * tilt is on the element around the stamp, since the keyframes of `.recap-stamp` own the stamp's `transform` and hold their last frame.
 */
const TILTS = [-8, 5, -3, 7, -6, 4, -2, 6, -5, 3] as const;

/** A run of the streak in one row: its first and last day, and the columns (from 0) it covers. */
interface Run {
  from: StampDay;
  to: StampDay;
  start: number;
  end: number;
}

/** The days of a row that are in the streak, as the runs they come in. A streak that goes over the end of a row has one run in each. */
function runsOf(week: (StampDay | null)[]): Run[] {
  const runs: Run[] = [];
  week.forEach((day, column) => {
    if (!day?.streak) return;
    const last = runs.at(-1);
    if (last && last.end === column - 1) {
      last.to = day;
      last.end = column;
    } else {
      runs.push({ from: day, to: day, start: column, end: column });
    }
  });
  return runs;
}

/**
 * One day. A stamped day is a circle of the palette's base with its number in the colour that reads on the base, which lands when the card
 * plays (`recap-stamp`, with the delay of its turn), and the busiest one has the amber ring inside its stamp, so that the ring lands with it. A
 * day that was not streamed is its number alone, in the strong colour. Every day lies above the band (`z-10`), which is behind the grid.
 */
function Day({ day, sizes, tilt, delay }: { day: StampDay; sizes: Sizes; tilt: number; delay: number }) {
  const marks = { "data-testid": `day-${day.date}`, "data-stamped": day.stamped, "data-streak": day.streak, "data-busiest": day.busiest };
  if (!day.stamped) {
    return (
      <span {...marks} className={`recap-num-label relative z-10 grid aspect-square place-items-center ${sizes.plain} leading-none text-recap-strong`}>
        {day.day}
      </span>
    );
  }
  return (
    <span {...marks} className="relative z-10" style={{ transform: `rotate(${tilt}deg)` }}>
      <span
        className={`recap-stamp recap-num-label relative grid aspect-square w-full place-items-center rounded-full bg-recap-base ${sizes.stamp} leading-none text-recap-on-base`}
        style={{ animationDelay: `${delay}ms` }}
      >
        {day.day}
        {day.busiest && (
          <span data-testid="busiest-ring" aria-hidden="true" className={`absolute rounded-full border-[#F59E0B] ${sizes.ring}`} />
        )}
      </span>
    </span>
  );
}

/**
 * One row of seven: its days and its blanks, and under them the band of the streak where the streak runs through the row. The band is a
 * grid of its own over the same seven columns, so that it takes the columns of its days without a measure: it spans them, and grows past
 * them (`sizes.band`): 4 px at the sides, a pill round the stamps as the mockup draws it, and above and below so little that the band of the
 * next row is 2 px away.
 */
function Week({ week, sizes, order, delays }: { week: (StampDay | null)[]; sizes: Sizes; order: Map<string, number>; delays: number[] }) {
  const runs = runsOf(week);
  return (
    <div data-testid="stamp-week" className={`relative grid grid-cols-7 ${sizes.gapX}`}>
      {week.map((day, column) => {
        if (!day) return <span key={`blank-${column}`} data-testid="stamp-blank" aria-hidden="true" className="aspect-square" />;
        const turn = order.get(day.date) ?? 0;
        return <Day key={day.date} day={day} sizes={sizes} tilt={TILTS[turn % TILTS.length]!} delay={delays[turn] ?? 0} />;
      })}
      {runs.length > 0 && (
        <div aria-hidden="true" className={`pointer-events-none absolute inset-0 z-0 grid grid-cols-7 grid-rows-1 ${sizes.gapX}`}>
          {runs.map((run) => (
            <span
              key={run.from.date}
              data-testid="stamp-band"
              data-from={run.from.date}
              data-to={run.to.date}
              style={{ gridColumn: `${run.start + 1} / ${run.end + 2}` }}
              className={`${sizes.band} rounded-full bg-recap-accent`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The stamp card of a month (spec §7.5): the lead and the number of days streamed, the longest streak on a pill of the accent, and the
 * collector's card itself: a title bar in the base colour, the weekdays, and the month from Sunday, a stamp of the base on each day that was
 * streamed, the longest streak banded in the accent, and an amber ring round the busiest day, which the last sentence names under the card.
 * The days that were not streamed are only printed. The card says no more than that, and it does not draw how long a day ran: that is in the
 * table for a screen reader (§13).
 *
 * On the page the stamps land one by one when the card comes into view (spec §10, motion.ts): 30 ms apart in the order of the days, all done
 * within 900 ms. The motion is the card's: its root holds the ref that watches it and the phase in `data-motion`, and a share frame draws its
 * own copy of the card, with its own `still` phase, outside this one's subtree, so every stamp is there in an image.
 *
 * The title bar says the name and 「集點卡」, and shows the whole name for every one that is published, the longest of which is 22 characters of
 * CJK and Latin. The bar is set by the width of the name (nameTier, Task 8's, which the cover goes by): a name of up to 7 full-width
 * characters is set in the size of the mockup; a wider one is a step smaller (never under 11 px on the page or 10 px in an image), and the
 * title takes a second line, balanced, where the first is not enough, which makes the bar taller by the line and keeps the date at its right.
 * Nothing cuts the title up to the longest name that is published; only a name longer than any is cut, to two lines, with the whole of it in
 * `title`. It is nothing but text (an image shows the 「…」 of a clamp only on an element that holds nothing but text), with a number in the
 * name held to its unit by a no-break space (glueUnits), as everywhere the name is shown: 「2 號機」 is not cut after 「2」.
 *
 * The lead and the title carry the VTuber's name, and break as a headline does (HEADLINE; spec §12: a line breaks only between words,
 * `keep-all` for CJK): at the copy's spaces, and after a 「，」, never inside a run of kana or Chinese characters, and the title at the name's
 * own spaces as well. So the 「有」 stays with the word before it and 「集點卡」 is kept whole, and no line is left with one of them alone. The
 * lead holds the name whole, as a NameLead does (NoBreakUnits' `whole`), for each name that heldName says: where the name does not fit on the
 * line, the whole of it goes to the next, after the 「，」, where NoBreakUnits writes a `<wbr>` (WebKit does not break between the 「，」 and the
 * held name without it). A run with no space in it breaks only where it cannot fit its line, which none of the published names does here. (The
 * `[word-break:normal]` that a headline sets on a show or a stream title is for words that can be long with no space in them, and not for a
 * name.)
 *
 * The card is one picture to a screen reader (`role="img"`, labelled with the headline), and its table sits beside it: the children of an image
 * are not read. The colours are the palette's roles, through the surface's own tokens, but the amber ring, which is the same in every palette;
 * the star is the mockup's gold one, since this card lies on the light surface.
 */
export function StampsCard({ view, mode }: { view: StampsView; mode: CardMode }) {
  const page = mode === "page";
  const [ref, phase] = useMotionPhase<HTMLDivElement>(page);
  const sizes = SIZES[mode];
  const tier = nameTier(view.name);
  const fit = tier === "full" ? "full" : "long";
  // The turn of each stamp, in the order of the days: the first of the month lands first.
  const stamped = view.weeks.flat().filter((day): day is StampDay => day !== null && day.stamped);
  const order = new Map(stamped.map((day, turn) => [day.date, turn]));
  const delays = stampDelays(stamped.length);
  return (
    <div ref={ref} data-testid="stamps" data-motion={phase} className="relative flex flex-col text-surface-fg">
      <p className={`${sizes.lead} leading-[1.4] ${HEADLINE}`}>
        <NoBreakUnits text={view.lead} whole={heldName(view.name)} />
      </p>
      <h2 aria-label={view.headline} className={`flex items-baseline ${sizes.numberGap}`}>
        <span className={`recap-num ${sizes.number} leading-none tracking-[-0.03em] tabular-nums text-recap-strong`}>{view.days}</span>
        <span className={`${sizes.unit} leading-[1.2] whitespace-nowrap`}>{view.unit}</span>
      </h2>
      {sizes.pill !== null && view.streak !== null && (
        <p
          data-testid="stamps-streak"
          className={`${sizes.pillGap} w-fit max-w-full self-start -rotate-2 rounded-full bg-recap-accent ${sizes.pill} text-balance break-keep text-recap-ink`}
        >
          <NoBreakUnits text={view.streak} />
        </p>
      )}
      <div className={`${sizes.cardGap} px-1`}>
        <div
          data-testid="stamp-card"
          role="img"
          aria-label={view.ariaLabel}
          className={`mx-auto w-full ${view.weeks.length > 5 ? sizes.cardTall : sizes.card} -rotate-[1.5deg] overflow-hidden rounded-[18px] border-2 border-recap-line bg-white`}
        >
          <div className={`flex items-center justify-between gap-3 bg-recap-base text-recap-on-base ${sizes.bar}`}>
            <span
              title={view.title}
              className={`min-w-0 ${sizes.title[fit]} leading-[1.25] ${HEADLINE}${tier === "beyond" ? " line-clamp-2" : ""}`}
            >
              {glueUnits(view.title)}
            </span>
            <span className={`recap-num-label flex-none ${sizes.date} leading-none tracking-[0.08em] whitespace-nowrap`}>{view.stamp}</span>
          </div>
          <div className={sizes.body}>
            <div data-testid="stamp-weekdays" aria-hidden="true" className={`grid grid-cols-7 ${sizes.gapX} text-center text-recap-strong ${sizes.weekdays}`}>
              {WEEKDAYS.map((weekday) => (
                <span key={weekday}>{weekday}</span>
              ))}
            </div>
            <div className={`flex flex-col ${sizes.gapY}`}>
              {view.weeks.map((week, row) => (
                <Week key={row} week={week} sizes={sizes} order={order} delays={delays} />
              ))}
            </div>
          </div>
        </div>
        {page && (
          // A table cannot shrink to the 1 px that `sr-only` asks of it, and this card's root is positioned (the star is placed on it), so the
          // table's own 768 px would count toward the area that scrolls the card: a card that fits would scroll. A block around it is held to
          // 1 px, and clips it.
          <div className="sr-only">
            <table>
              <caption>每天播了多久</caption>
              <thead>
                <tr>
                  <th scope="col">日期</th>
                  <th scope="col">播了多久</th>
                </tr>
              </thead>
              <tbody>
                {view.table.map((row) => (
                  <tr key={row.date}>
                    <th scope="row">{row.date}</th>
                    <td>{row.hours}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {mode !== "post" && view.busiest !== null && (
        <p data-testid="stamps-busiest" className={`${sizes.lineGap} flex items-center gap-2 ${sizes.line} leading-[1.4]`}>
          <span data-testid="busiest-mark" aria-hidden="true" className="h-[15px] w-[15px] flex-none rounded-full border-[2.5px] border-[#F59E0B]" />
          <span className="text-balance break-keep">
            <NoBreakUnits text={view.busiest} />
          </span>
        </p>
      )}
      <Sparkle size={sizes.star} color="gold" className={`absolute ${sizes.starAt}`} />
    </div>
  );
}
