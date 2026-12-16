"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  archiveTotal, archiveYearMonths, archiveYears, formatArchiveMonth, latestArchiveMonth,
  stepArchiveMonth,
} from "@/lib/archive-nav";
import type { ArchiveIndex } from "@/lib/types";
import NumberText from "./NumberText";

// What a control of the navigator is (site redesign §7.9): an outline in the look's line with the page's ink in it, and a tint of that ink under a pointer that hovers. The one that is chosen
// is solid, in the colours of a filled control. The ring of a focused control is the page's (`.tl-page :focus-visible`), so none is asked for here, and only the text and its fill fade:
// `transition-colors` would fade the outline's colour as well, and the ring would come in from the text's colour.
const CONTROL = "border-[1.5px] transition-[color,background-color]";
const IDLE = "border-[var(--tl-line)] text-[var(--tl-fg)] hover:bg-[color-mix(in_srgb,var(--tl-fg)_8%,transparent)]";
const CHOSEN = "border-[var(--tl-solid-bg)] bg-[var(--tl-solid-bg)] text-[var(--tl-solid-fg)]";
// The year of the chosen month is marked as well, but it is not the one that is chosen, so it is not solid: it has the ink for its line and a well behind it.
const YEAR_OF_CHOSEN = "border-[var(--tl-fg)] bg-[var(--tl-well)] text-[var(--tl-fg)]";
// A month that holds nothing is plain words in the quiet colour, which is legible on the panel where an opacity over the ink would not be. It has no line and no hover.
const EMPTY = "cursor-not-allowed border-transparent text-[var(--tl-muted)]";

/** "2025-11" → "2025/11", for the compact step buttons. */
const short = (month: string) => month.replace("-", "/");

/**
 * Reading 16,000 finished streams as one list is not a bandwidth problem — the whole
 * archive is ~1.6 MB gzipped — it is a DOM problem: every month adds ~7,400 nodes and
 * ~730 thumbnails. So history is navigated a month at a time rather than accumulated,
 * which keeps the rail bounded however far back you go.
 */
export default function ArchiveNavigator({
  index,
  kind,
  month,
  onSelect,
  onRetry,
  loading,
  error,
}: {
  index: ArchiveIndex;
  kind: "recent" | "milestone";
  month: string | null;
  onSelect: (month: string) => void;
  onRetry: () => void;
  loading: boolean;
  error: boolean;
}) {
  const years = archiveYears(index, kind);
  const current = month ?? latestArchiveMonth(index, kind);
  if (years.length === 0 || !current) return null;

  const unit = kind === "recent" ? "場" : "筆";
  const year = current.slice(0, 4);
  const cells = archiveYearMonths(index, kind, year);
  const count = cells.find((cell) => cell.month === current)?.count ?? 0;
  const older = stepArchiveMonth(index, kind, current, -1);
  const newer = stepArchiveMonth(index, kind, current, 1);
  const since = archiveYearMonths(index, kind, years[0]!.year).find((cell) => cell.count > 0)?.month;

  return (
    <section aria-labelledby="archive-navigator-heading" className="tl-panel tl-block mt-5 p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <h2 id="archive-navigator-heading" className="text-[16px]">
            歷史封存
          </h2>
          <span className="text-xs text-[var(--tl-muted)]">
            選擇月份，查看當月完整紀錄
          </span>
        </div>
        <NumberText
          text={`共 ${archiveTotal(index, kind).toLocaleString()} ${unit}${since ? ` · ${short(since)} 起` : ""}`}
          className="text-xs text-[var(--tl-muted)]"
        />
      </div>

      {/* The room round the years is the room that the ring of a focused one needs: a box that scrolls clips what is outside it. */}
      <div className="scrollbar-none -mx-1 -mt-1 mb-1.5 flex gap-1.5 overflow-x-auto p-1">
        {years.map((entry) => {
          const active = entry.year === year;
          return (
            <button
              key={entry.year}
              type="button"
              aria-label={`${entry.year} 年`}
              aria-pressed={active}
              onClick={() => {
                const target = latestArchiveMonth(index, kind, entry.year);
                if (target) onSelect(target);
              }}
              className={[
                "flex h-11 min-w-[62px] flex-1 flex-col items-center justify-center rounded-[14px] text-sm",
                CONTROL,
                active ? YEAR_OF_CHOSEN : IDLE,
              ].join(" ")}
            >
              <NumberText text={entry.year} />
              <NumberText text={entry.total.toLocaleString()} className="text-[11px] text-[var(--tl-muted)]" />
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
        {cells.map((cell) => {
          const active = cell.month === current;
          const empty = cell.count === 0;
          return (
            <button
              key={cell.month}
              type="button"
              aria-label={`${year} 年 ${Number(cell.month.slice(5))} 月`}
              aria-pressed={active}
              disabled={empty}
              onClick={() => onSelect(cell.month)}
              className={[
                "flex h-[52px] flex-col justify-center rounded-[14px] px-2.5 py-2 text-left sm:px-3",
                CONTROL,
                active ? CHOSEN : empty ? EMPTY : IDLE,
              ].join(" ")}
            >
              <NumberText text={cell.label} className="text-[13px]" />
              {empty ? (
                <span className="text-[11px]">—</span>
              ) : (
                <NumberText text={`${cell.count.toLocaleString()} ${unit}`} className={`text-[11px] ${active ? "" : "text-[var(--tl-muted)]"}`} />
              )}
            </button>
          );
        })}
      </div>

      {/* The months before and after, under the month that is open on a phone, which has no room for all three in a row. */}
      <div className="mt-3.5 grid grid-cols-2 gap-3 border-t-[1.5px] border-[var(--tl-line)] pt-3.5 sm:flex sm:items-center sm:justify-between">
        <button
          type="button"
          aria-label="更早的月份"
          disabled={!older || loading}
          onClick={() => older && onSelect(older)}
          className="tl-pill-button px-3 disabled:cursor-not-allowed"
        >
          <ChevronLeft size={14} strokeWidth={2.4} aria-hidden="true" />
          {older ? <NumberText text={short(older)} /> : <span>—</span>}
        </button>

        <div role="status" aria-live="polite" className="order-first col-span-2 min-w-0 text-center sm:order-none sm:col-span-1">
          <NumberText text={formatArchiveMonth(current)} className="block text-[17px]" />
          <div className="text-xs text-[var(--tl-muted)]">
            {loading ? "載入中…" : error ? "載入失敗" : (
              <><NumberText text={`當月 ${count.toLocaleString()} ${unit}`} /><span className="hidden sm:inline"> · 由新到舊</span></>
            )}
          </div>
        </div>

        <button
          type="button"
          aria-label="更新的月份"
          disabled={!newer || loading}
          onClick={() => newer && onSelect(newer)}
          className="tl-pill-button px-3 disabled:cursor-not-allowed"
        >
          {newer ? <NumberText text={short(newer)} /> : <span>—</span>}
          <ChevronRight size={14} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </div>

      {error && (
        <div className="mt-3 text-center">
          <button type="button" onClick={onRetry} className="tl-pill-button px-5">
            重新載入這個月
          </button>
        </div>
      )}
    </section>
  );
}
