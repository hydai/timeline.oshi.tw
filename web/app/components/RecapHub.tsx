"use client";

import { Suspense, useEffect, useMemo, useState, type CSSProperties } from "react";
import { preload } from "react-dom";
import { Search } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import ChannelAvatar from "@/app/components/ChannelAvatar";
import type { ChannelPalettes } from "@/lib/channel-looks";
import { SITE_COVERAGE, SITE_COVERAGE_PARTIAL, SITE_MONTH_COVERAGE } from "@/lib/recap/config";
import { fetchRecapIndex, findPeriod, RECAP_BASE_URL, recapIndexUrl } from "@/lib/recap/data";
import { defaultHubPeriod, hubChannels, hubPeriods, matchesHubQuery, type HubPeriod } from "@/lib/recap/entries";
import { isPartialYear } from "@/lib/recap/format";
import type { RecapIndex } from "@/lib/recap/types";
import { periodWords, type PeriodWords } from "@/lib/recap/views/context";
import { fetchSnapshot, SNAPSHOT_URL } from "@/lib/snapshot";
import type { Snapshot } from "@/lib/types";
import { NEUTRAL_PALETTE } from "./look";
import NumberText from "./NumberText";
import NightBackground from "./recap/NightBackground";
import { NoBreakUnits } from "./recap/NoBreakUnits";
import { Sparkle } from "./recap/Sparkle";
import { paletteVars } from "./recap/surfaces";
import { NOTE, PILL } from "./recipes";
import ThemeToggle from "./ThemeToggle";
import { timelineFontFace } from "./timelineFont";

// The words of a promotion talk to the reader (UI §12), which is why the entry point says 「你推」 where a card never says 「你」. A description
// breaks between its phrases, after a 「，」 or a 「、」, and not inside one (spec §12: `break-keep`): at 320 to 390 px the month's broke inside
// 「幾個小時」.
const YEAR_DESCRIPTION = "找到你推，看看這一年播了幾個小時、最常幾點開台、最長連續開了幾天。";
const MONTH_DESCRIPTION = "找到你推，看看這個月播了幾個小時、最長連續開了幾天。";
const NO_MATCH = "找不到符合的 VTuber";

/**
 * The top bar: the site's wordmark, which leads home, then the way to how the numbers are counted and the theme toggle. It is the hub's own, and not a form of
 * the timeline's Header, whose wordmark is the home page's heading: here the title is the heading, and the wordmark is a link and no more. Every link of the hub
 * is a plain <a>, so that it loads a page of its own (plan decision 14). Every control is 44 px high, and the ring of a focused one is the page's.
 *
 * A screen under 360 px has no room to spare. Measured in Chromium with the subset, the wordmark is 159.4 px at 22 px and 144.9 px at 20 px, and 「統計方式」 is
 * 56 px: there the wordmark is 20 px, the pill has 12 px of room on each side and the row 6 px between its items, which is 284 of the 288 px that a page of 320 px
 * leaves, so the three stay on one row. Tailwind's `max-[360px]:` is a width under 360 px.
 */
function HubBar() {
  return (
    <header className="flex items-center gap-2 pt-4 max-[360px]:gap-1.5">
      <div className="min-w-0 flex-1 text-[22px] max-[360px]:text-[20px] sm:text-[26px]">
        <a href="/" aria-label="timeline.oshi.tw 首頁" className="inline-flex h-11 items-center">
          {/* One item of the link's row, so that the address is laid out as one run of text. */}
          <span>timeline<span className="text-[var(--tl-pink)]">.</span>oshi.tw</span>
        </a>
      </div>
      <a href="/recap/about" className="tl-pill-button flex-none px-4 max-[360px]:px-3">統計方式</a>
      <ThemeToggle />
    </header>
  );
}

/**
 * The title, as the cover of a recap writes it: the period, 「2026」 or 「2026 年 11 月」, in the site's pink over 「直播回顧」 and a gold star, the two lines one
 * heading named as one sentence, 「2026 直播回顧」. The period's line is 22 px high and does not wrap, with its numbers in Nunito 900. A hub that has no period to
 * name, while the recaps load, when they cannot be read and when none is published, keeps the line empty, so that 「直播回顧」 does not move when a period comes.
 * While the recaps load the page has no heading yet (`heading` false), since the period is not known: the title is drawn for the eye alone, and the note under
 * it says what is going on.
 */
function HubTitle({ words, heading = true }: { words?: PeriodWords; heading?: boolean }) {
  const lines = (
    <>
      {words ? (
        <NumberText text={words.name} big className="block h-[22px] text-[18px] leading-[22px] tracking-[0.04em] whitespace-nowrap text-[var(--tl-pink)]" />
      ) : (
        <span aria-hidden="true" className="block h-[22px]" />
      )}
      <span className="mt-0.5 block text-[36px] leading-[1.15]">
        直播回顧
        <Sparkle size={18} color="gold" className="ml-2 inline-block align-top" />
      </span>
    </>
  );
  return heading
    ? <h1 aria-label={words?.title} className="mt-[26px] text-balance">{lines}</h1>
    : <div aria-hidden="true" className="mt-[26px] text-balance">{lines}</div>;
}

/** The page before the recaps are there: the title without a period, and 「載入中…」 in a note of the page. Nothing spins or pulses. The exported page has it in its HTML. */
function HubLoading() {
  return (
    <>
      <HubTitle heading={false} />
      <div role="status" className={`${NOTE} mt-6 p-6`}>載入中…</div>
    </>
  );
}

function HubFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <>
      <HubTitle />
      <div className={`${NOTE} mt-6 p-6`}>
        <p role="alert">回顧暫時讀不到，請稍後再試</p>
        <button type="button" onClick={onRetry} className={`${PILL} mt-3`}>重試</button>
      </div>
    </>
  );
}

function HubEmpty() {
  return (
    <>
      <HubTitle />
      <div className={`${NOTE} mt-6 p-6`}>
        <p>還沒有公開的回顧。</p>
        <a href="/" className={`${PILL} mt-3`}>回到直播時間軸</a>
      </div>
    </>
  );
}

/**
 * The search and the periods in one panel, as the home page's filter bar has its picker and its types in one (CommandBar): `.tl-panel.tl-bar`, with 6 px of room round a row. It does
 * not stick to the top of the screen, as that one does: the periods only grow in number, a new month every month, so a bar that stuck would grow taller down the screen and sit over
 * the cards for good. The row has no `md:flex-nowrap`, which CommandBar's has. On a phone the search has a row to itself and the periods share the one under it; from 768 px the periods
 * sit beside the search while they fit, and drop to a row of their own under it when they do not.
 *
 * The page gives a focused control 8 px of room when a key scrolls it into view (`.tl-page :focus-visible:not(.tl-bar *)`, with `--tl-bar-room` 8 px on this page), and leaves out what
 * is in a `.tl-bar`, since the home page's bar sticks and is always in view. This panel has the look of a bar and does not stick, so the search and each period take that room themselves,
 * as `scroll-my-2`: without it Shift+Tab stopped with one of them 0.4 px from the top of the screen and its ring cut off (measured), where a card stops 7.6 px from it.
 *
 * The search is the field of the home page's picker, a well 44 px high with a magnifier in it, and the box of the two is the `role="search"`. Its name is its own (`aria-label`), and no line
 * of words stands over it. Its words are 16 px, not the picker's 15, since iOS Safari zooms into a field that is focused under 16 px.
 *
 * The periods are the timeline's types (TimelineTypeFilter): a well of buttons 38 px high, each made 44 px to tap by its `::after`, which reaches 3 px above and below it, so that the 6 px
 * between two rows of a wrapping well is what the reach of the buttons leaves, and the 44 px of the two rows touch and do not overlap. On a phone the well spans the panel and its buttons
 * share their row; from 768 px a button is as wide as its label and the well as wide as its buttons. A button has no `min-w-*`: a row takes as many buttons as fit by their labels, which
 * then share it, and a minimum width would stand in for the label's in packing the rows. With `min-w-11` a well of five buttons that wrapped put all five in one row, over each other
 * (measured). A label that names its year is wide, 「2026 年 12 月」 is 90.8 px, so three fit a row from 360 px, and two or three at 320.
 */
function HubFilters({ periods, chosenId, query, onQuery, onPick }: {
  periods: HubPeriod[];
  chosenId: string;
  query: string;
  onQuery: (query: string) => void;
  onPick: (periodId: string) => void;
}) {
  return (
    <div className="tl-panel tl-bar mt-[22px] p-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <div role="search" className="relative w-full md:w-auto md:min-w-0 md:flex-[1_1_260px]">
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--tl-muted)]" aria-hidden />
          <input
            type="text"
            aria-label="找 VTuber"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            placeholder="名字、@handle 或團體"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            className="h-11 w-full min-w-0 scroll-my-2 rounded-[18px] border-[1.5px] border-[var(--tl-line)] bg-[var(--tl-well)] pr-4 pl-10 text-base text-[var(--tl-fg)] placeholder:text-[var(--tl-muted)]"
          />
        </div>
        <div role="group" aria-label="期間" className="flex w-full flex-wrap gap-x-0.5 gap-y-1.5 rounded-[16px] bg-[var(--tl-well)] p-[3px] md:w-auto md:flex-[0_1_auto]">
          {periods.map((period) => {
            const picked = period.id === chosenId;
            return (
              <button
                key={period.id}
                type="button"
                aria-pressed={picked}
                onClick={() => onPick(period.id)}
                className={[
                  "relative flex h-[38px] flex-1 scroll-my-2 items-center justify-center rounded-[13px] px-1 text-[14px] whitespace-nowrap",
                  // The rest of the 44 px: 3 px above the button and 3 px below it, which are the well's own.
                  "after:absolute after:inset-x-0 after:-inset-y-[3px]",
                  "md:flex-none md:px-[18px]",
                  // The text and the fill move, and the ring does not: `transition-colors` would fade its colour in from the label's own.
                  "transition-[color,background-color]",
                  picked
                    ? "bg-[var(--tl-solid-bg)] text-[var(--tl-solid-fg)]"
                    : "text-[var(--tl-fg)] hover:bg-[color-mix(in_srgb,var(--tl-fg)_8%,transparent)]",
                ].join(" ")}
              >
                <NumberText text={period.label} />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface ReadyProps {
  index: RecapIndex;
  snapshot: Snapshot | null;
  nowMs: number;
  /** `?period=`, which names a period that may not be one. */
  requested: string | null;
}

/**
 * The hub (UI §9.3): the period's heading, the periods to choose from, a search, and the VTubers who have a recap in the period. The
 * period is the one `?period=` names, else the default one, so that 「關閉」 on a recap comes back to the same period (plan decision 16).
 * The index has at least one period.
 */
function HubReady({ index, snapshot, nowMs, requested }: ReadyProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const periods = useMemo(() => hubPeriods(index), [index]);
  const chosen = periods.find((candidate) => candidate.id === requested)
    ?? periods.find((candidate) => candidate.id === defaultHubPeriod(index, nowMs))
    ?? periods[0]!;
  const period = findPeriod(index, chosen.id)!;
  const words = periodWords(period);
  // A year says what it covers once its wording is decided (plan decision 12). A year counted only to part of its length (`isPartialYear`) has no 「全年」
  // to say, so it says where its numbers stop first. A month always says both platforms, whole (UI §10), the one that ends on the day an early year does too.
  const coverage = chosen.month !== null
    ? SITE_MONTH_COVERAGE
    : isPartialYear(period)
      ? [words.cutoffDay, SITE_COVERAGE_PARTIAL[chosen.year]].filter(Boolean).join(" · ")
      : SITE_COVERAGE[chosen.year];
  const channels = useMemo(() => hubChannels(period, snapshot), [period, snapshot]);
  const shown = channels.filter((channel) => matchesHubQuery(channel, query));

  return (
    <>
      <HubTitle words={words} />
      <p className="mt-2.5 text-[15px] leading-[1.6] text-balance break-keep text-[var(--tl-muted)]">
        <NoBreakUnits text={words.isMonth ? MONTH_DESCRIPTION : YEAR_DESCRIPTION} />
      </p>
      {/* A note of facts joined by dots, so it is held phrase by phrase and balanced, as the notes of the cards are: a line breaks only after a dot. The pill of a
          year that stops early is longer than the line of a 320 px page, where a plain line left its last word alone. Its numbers are Nunito's, as the timeline
          sets a number. The pill is inline-flex, which would make each phrase a flex item of its own and drop the spaces between them, so its text is one span,
          which balances it. */}
      {coverage && (
        <p className="mt-3.5 inline-flex min-h-8 items-center rounded-full border-[1.5px] border-[var(--tl-line)] bg-[var(--tl-card)] px-3.5 text-[13px] text-[var(--tl-muted)]">
          <NumberText text={coverage} phrases className="text-balance" />
        </p>
      )}

      {/* Another period changes the address and not the place on the page: the page stays where the reader has scrolled it (`scroll: false`), as it does when the
          timeline changes its address (useTimelineUrl). */}
      <HubFilters
        periods={periods}
        chosenId={chosen.id}
        query={query}
        onQuery={setQuery}
        onPick={(periodId) => router.replace(`/recap?period=${periodId}`, { scroll: false })}
      />

      {shown.length > 0 && (
        <ul className="mt-6 grid grid-cols-3 gap-x-3 gap-y-5">
          {shown.map((channel) => (
            <li key={channel.channelId}>
              <a href={channel.href} className="flex flex-col items-center gap-2 rounded-[16px] px-1 py-2 text-center">
                <ChannelAvatar src={channel.avatar} name={channel.displayName} size={64} />
                <span className="text-[14px] leading-snug font-semibold break-words text-balance text-[#F8FAFC]">{channel.displayName}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {/* Always in the page, so that a screen reader that is told of a change in it hears the words when they come. */}
      <p role="status" className={shown.length === 0 ? "mt-10 text-center text-[15px] text-[#E2E8F0]" : "sr-only"}>
        {shown.length === 0 ? NO_MATCH : ""}
      </p>
    </>
  );
}

/** What loading ended in. */
type Settled = { kind: "ready"; index: RecapIndex; snapshot: Snapshot | null; nowMs: number } | { kind: "error" };

/**
 * Reads the index and the snapshot. The index is what the hub is made of, so it rejects when the index cannot be read, and 404 is the
 * state of nothing published (an empty index). The snapshot only adds the groups, the handles and fresher avatars, so the hub lists
 * everybody without it. It waits for both, so that the grid is not put in one order and then another. A retry asks the data host
 * about everything, whatever the browser kept.
 */
async function load(force: boolean): Promise<Settled> {
  const options = force ? { force: true } : undefined;
  const [index, snapshot] = await Promise.all([
    fetchRecapIndex(recapIndexUrl(RECAP_BASE_URL), options),
    fetchSnapshot(SNAPSHOT_URL, options).catch(() => null),
  ]);
  return { kind: "ready", index, snapshot, nowMs: Date.now() };
}

function HubLoader() {
  const requested = useSearchParams().get("period");
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled | null>(null);

  useEffect(() => {
    let current = true;
    load(attempt > 0).then(
      (next) => { if (current) setSettled(next); },
      () => { if (current) setSettled({ kind: "error" }); },
    );
    return () => {
      current = false;
    };
  }, [attempt]);

  if (!settled) return <HubLoading />;
  if (settled.kind === "error") {
    return <HubFailed onRetry={() => { setSettled(null); setAttempt((count) => count + 1); }} />;
  }
  if (settled.index.periods.length === 0) return <HubEmpty />;
  return <HubReady index={settled.index} snapshot={settled.snapshot} nowMs={settled.nowMs} requested={requested} />;
}

/**
 * The page of the hub, /recap (UI §9.3): a page of the site in the house look, as the home page is, with the house's roles on its root. In dark the night stands
 * fixed behind it, and the page scrolls over it as a document. The exported page holds the top bar, the title without a period and 「載入中…」: the recaps are
 * published after the build, so the hub reads them in the browser from the data host. `useSearchParams` reads the query in the browser too, so it sits inside a
 * Suspense boundary, as a static export needs.
 *
 * `font` is the Huninn subset that the build cut for the timeline's words, which hold the hub's. As TimelinePage does, the page preloads it and declares its face
 * outside the boundary, so that the exported page has both, and `.tl-type` on the root sets the words in it. `palettes` are the colours that the build has for the
 * VTubers, by channel, for the list, which is not drawn in them yet.
 */
export default function RecapHub({ font = null }: { palettes?: ChannelPalettes; font?: string | null }) {
  // A crossorigin preload, since a font is always fetched with CORS, even from the same origin.
  if (font) preload(font, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  // The search and the periods do not stick to the top of the screen as the timeline's bar does, so what a key brings into view is kept only 8 px clear of the top.
  return (
    <div className="tl-page tl-type" data-look="house" style={{ ...paletteVars(NEUTRAL_PALETTE), "--tl-bar-room": "8px" } as CSSProperties}>
      <NightBackground className="pointer-events-none fixed inset-0 -z-10 hidden dark:block" />
      {font && <style href="timeline-huninn" precedence="default">{timelineFontFace(font)}</style>}
      <div className="mx-auto max-w-[760px] px-4">
        <HubBar />
        <main>
          <Suspense fallback={<HubLoading />}>
            <HubLoader />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
