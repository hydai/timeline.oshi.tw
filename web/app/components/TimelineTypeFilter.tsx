"use client";

import { useId } from "react";
import type { TimelineKind, TimelineKindCounts } from "@/lib/filter";

interface FilterOption {
  kind: TimelineKind | null;
  label: string;
  ariaLabel: string;
}

const FILTER_OPTIONS: FilterOption[] = [
  { kind: null, label: "全部", ariaLabel: "全部類型" },
  { kind: "live", label: "直播中", ariaLabel: "正在直播" },
  { kind: "upcoming", label: "預定", ariaLabel: "預定直播" },
  { kind: "recent", label: "已完成", ariaLabel: "已完成直播" },
  { kind: "milestone", label: "里程碑", ariaLabel: "重要里程碑" },
];

/**
 * A segmented control rather than a row of chips, so every type fits one row on a phone. The chosen type is a filled pill
 * (`--tl-solid-bg`), in a well that is 3 px round the pills and 2 px between them, as the design has it.
 *
 * Each type is a 44 px target, and the button is the pill: 38 px high, with the other 6 px made by its `::after`, which reaches 3 px above and
 * below it, over the well's own. The ring of the page is an outline 2 px from the box of the button, so it sits 2 px from the pill that is painted,
 * as the spec has it. A box of 44 px with a transparent border, and a pill that is only what the border leaves, would put the ring 5 px away.
 *
 * Only 直播中 carries a count, in a round sticker in the colours that the look gives it: it is what the page is opened for, and
 * what is ahead and the lifetime size of the archive say nothing about which type to look at next. It counts from 1, as the mockups draw it:
 * while nobody is live there is no number, and the live section of the page says that nobody is.
 */
export default function TimelineTypeFilter({
  counts,
  selected,
  onSelect,
}: {
  counts: TimelineKindCounts;
  selected: TimelineKind | null;
  onSelect: (kind: TimelineKind | null) => void;
}) {
  const baseId = useId();
  return (
    <section aria-labelledby="timeline-type-filter-heading" className="w-full min-w-0 md:w-auto">
      <h2 id="timeline-type-filter-heading" className="sr-only">
        依內容類型篩選
      </h2>
      <div className="flex gap-0.5 rounded-[16px] bg-[var(--tl-well)] p-[3px]">
        {FILTER_OPTIONS.map((option) => {
          const active = selected === option.kind;
          const count = option.kind === "live" && counts.live > 0 ? counts.live : null;
          const countId = `${baseId}-${option.kind}-count`;

          return (
            <button
              key={option.ariaLabel}
              type="button"
              aria-label={option.ariaLabel}
              aria-describedby={count !== null ? countId : undefined}
              aria-pressed={active}
              title={option.ariaLabel}
              onClick={() => onSelect(option.kind)}
              className={[
                // The tightest phones (320px) get a smaller label and gap so no type is cut short.
                "relative flex h-[38px] min-w-11 flex-auto items-center justify-center gap-0.5 rounded-[13px] px-1 text-[12px] whitespace-nowrap",
                // The rest of the 44 px: 3 px above the pill and 3 px below it, which are the well's own.
                "after:absolute after:inset-x-0 after:-inset-y-[3px]",
                "min-[360px]:gap-1 min-[360px]:text-[13.5px] sm:gap-1.5 sm:px-3 md:flex-none",
                // The text and the fill move, and the ring does not: `transition-colors` would fade its colour in from the label's own.
                "transition-[color,background-color]",
                active
                  ? "bg-[var(--tl-solid-bg)] text-[var(--tl-solid-fg)]"
                  : "text-[var(--tl-fg)] hover:bg-[color-mix(in_srgb,var(--tl-fg)_8%,transparent)]",
              ].join(" ")}
            >
              <span className="truncate">{option.label}</span>
              {count !== null && (
                <span
                  id={countId}
                  className="tl-num min-w-4 flex-none rounded-[9px] bg-[var(--tl-count-bg)] px-[3px] text-center text-[11px] leading-4 text-[var(--tl-count-fg)] min-[360px]:min-w-[18px] min-[360px]:px-[5px]"
                >
                  {count}<span className="sr-only">場</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
