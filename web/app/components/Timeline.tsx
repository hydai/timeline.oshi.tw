"use client";
import { useMemo, type CSSProperties, type ReactNode } from "react";
import { buildRail, type RailMode, type RailRow } from "@/lib/rail";
import type { TimelineItem } from "@/lib/types";
import StreamCard, { type CardPage } from "./StreamCard";
import MilestoneCard from "./MilestoneCard";
import EmptyState from "./EmptyState";
import { useChannelPalette } from "./LooksContext";

// The rail of the timeline (site redesign §7.5 and §7.6): a row for each item, with its time at the left, a bead on the line in the middle and its card at
// the right, and a sticker for each day. The row starts 8 px outside the page's column, as the mockups draw it, so that a clock has its 44 px and the card
// loses none of its width to it.
const ROW = "-ml-2 grid grid-cols-[44px_20px_minmax(0,1fr)] items-start";
/** The sticker row of a day, or of the group with no time: its sticker is 2 px in from the edge of the page, and 4 px further from the row above. */
const STICKER_ROW = "ml-0.5 mt-1 flex items-center gap-2";
const MUTED = "text-[var(--tl-muted)]";
/** What follows a sticker across the row: a thin line in the look's line colour. It is no more than a decoration. */
const STICKER_LINE = "h-px flex-1 bg-[var(--tl-line)]";
const NO_ITEMS: TimelineItem[] = [];
/**
 * The words that stand where the clock of an item would be, when it has none: a milestone is an all-day event, and a stream with no time that anyone believes is
 * still to be told one. A stream that is on air waits for no time, so with no known start it has no words there, and its card says that it is on air.
 */
const NO_CLOCK: Record<TimelineItem["kind"], string> = { milestone: "全天", upcoming: "待定", recent: "待定", live: "" };

/**
 * The sticker after the heading of a section, which says how many there are (site redesign §7.4): the site's pink on the home page and the base of the
 * VTuber on their page, each with the colour of its text. It stays tilted and does not move. Both counts are of streams, the live ones and the scheduled
 * ones, so a screen reader hears 「場」 after the number, as it does after the type filter's counts, and the sticker shows the number alone.
 */
export function CountSticker({ count, page }: { count: number; page: CardPage }) {
  const colours = page === "home" ? "bg-[var(--tl-count-bg)] text-[var(--tl-count-fg)]" : "bg-recap-base text-recap-on-base";
  return (
    <span className={`tl-num-big inline-grid min-h-[26px] min-w-[26px] -rotate-4 place-items-center rounded-[13px] px-[7px] text-[14px] leading-none ${colours}`}>
      {count}<span className="sr-only">場</span>
    </span>
  );
}

/**
 * A section of the page's rail: a landmark that its heading names, and what it lists below. `aside` goes on the heading after its words: a count sticker,
 * or the month of the history. The heading is 21 px, and 24 px from 640 px.
 */
export function RailSection({ id, title, aside, className = "mt-7", children }: {
  id: string;
  title: string;
  aside?: ReactNode;
  /** The space that sets the section apart from what is above it, unless something else already does. */
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={className}>
      <h2 id={id} className="mb-2.5 flex items-center gap-2 text-[21px] sm:text-[24px]">
        {title}
        {aside}
      </h2>
      {children}
    </section>
  );
}

/** A day: its sticker, today's solid and the others hollow, then its date and a thin line to the edge. The group of streams with no believable time has no date. */
function StickerRow({ row }: { row: Extract<RailRow, { type: "day" | "undated" }> }) {
  if (row.type === "undated") {
    return (
      <div className={STICKER_ROW}>
        <span className="tl-sticker">時間未定</span>
        <span aria-hidden className={STICKER_LINE} />
      </div>
    );
  }
  return (
    <div className={STICKER_ROW}>
      <span className={row.isToday ? "tl-sticker tl-sticker-solid" : "tl-sticker"}>{row.title}</span>
      {row.date && <span className={`tl-num text-[13px] ${MUTED}`}>{row.date}</span>}
      <span aria-hidden className={STICKER_LINE} />
    </div>
  );
}

/**
 * An item: its time, the bead of its VTuber on the line, and its card. The line runs from bead to bead inside a group, and stops at the last bead of it,
 * so `connected` is whether another row of the group follows. The bead has the base of its VTuber on itself alone: the card beside it carries the whole
 * palette already. A time that is over is quiet, and so are the words that stand where a clock would be.
 */
function ItemRow({ row, connected, nowMs, page, debutYears }: {
  row: Extract<RailRow, { type: "item" }>;
  connected: boolean;
  nowMs: number;
  page: CardPage;
  debutYears?: Map<string, number>;
}) {
  const { item } = row;
  const palette = useChannelPalette(item.kind === "milestone" ? item.milestone.channelId : item.stream.channelId);
  const label = row.clock || NO_CLOCK[item.kind];

  return (
    <div className={ROW}>
      <div className="pt-3.5 text-right">
        <span className={item.kind === "recent" || !row.clock ? `tl-num text-[13.5px] leading-none ${MUTED}` : "tl-num text-[13.5px] leading-none"}>{label}</span>
      </div>
      <div className="relative self-stretch">
        {/* The line overshoots the gap between the rows by the height of it, so that it reads as one line and not as a dotted one. */}
        {connected && <span aria-hidden className="absolute -bottom-3 left-2 top-0 w-0.5 rounded-[1px] bg-[var(--tl-line)]" />}
        <span aria-hidden className="tl-bead absolute left-[3px] top-[15px]" style={{ "--recap-base": palette.base } as CSSProperties} />
      </div>
      <div className="min-w-0 pl-1.5">
        {item.kind === "milestone" ? (
          <MilestoneCard
            milestone={item.milestone}
            channel={item.channel}
            debutYear={debutYears?.get(item.milestone.channelId)}
            nowMs={nowMs}
          />
        ) : (
          <StreamCard kind={item.kind} stream={item.stream} channel={item.channel} nowMs={nowMs} page={page} undated={row.undated} />
        )}
      </div>
    </div>
  );
}

/**
 * One list of the timeline laid out as a rail (`buildRail` says how). `page` is the page that the rail is on, which its cards read: a VTuber's page names
 * the platform on a card, and the others name the VTuber. `undated` is the group of an `ahead` rail that has no believable time. A rail with nothing in it
 * is the empty state, with whatever way out the page offers.
 */
export default function Timeline({ items, nowMs, mode, undated = NO_ITEMS, page, debutYears, emptyActions }: {
  items: TimelineItem[];
  nowMs: number;
  mode: RailMode;
  undated?: TimelineItem[];
  page: CardPage;
  /** Each channel's debut year, so an anniversary can say which one it is. */
  debutYears?: Map<string, number>;
  emptyActions?: ReactNode;
}) {
  const rows = useMemo(() => buildRail(items, nowMs, mode, undated), [items, nowMs, mode, undated]);

  if (!rows.some((row) => row.type === "item")) return <EmptyState actions={emptyActions} />;

  return (
    <div className="flex flex-col gap-3">
      {rows.map((row, at) => {
        switch (row.type) {
          case "day":
          case "undated":
            return <StickerRow key={row.key} row={row} />;
          case "item":
            return <ItemRow key={row.key} row={row} connected={rows[at + 1]?.type === "item"} nowMs={nowMs} page={page} debutYears={debutYears} />;
          case "tail":
            // The line stops at the last bead of a group, so the end of the rail has nothing left to draw.
            return null;
        }
      })}
    </div>
  );
}
