"use client";

import { Suspense, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ChannelAvatar from "@/app/components/ChannelAvatar";
import { SITE_COVERAGE, SITE_COVERAGE_PARTIAL, SITE_MONTH_COVERAGE } from "@/lib/recap/config";
import { fetchRecapIndex, findPeriod, RECAP_BASE_URL, recapIndexUrl } from "@/lib/recap/data";
import { defaultHubPeriod, hubChannels, hubPeriods, matchesHubQuery } from "@/lib/recap/entries";
import { isPartialYear } from "@/lib/recap/format";
import type { RecapIndex } from "@/lib/recap/types";
import { periodWords } from "@/lib/recap/views/context";
import { fetchSnapshot, SNAPSHOT_URL } from "@/lib/snapshot";
import type { Snapshot } from "@/lib/types";
import NightBackground from "./recap/NightBackground";
import { NoBreakUnits } from "./recap/NoBreakUnits";

// The words of a promotion talk to the reader (UI §12), which is why the entry point says 「你推」 where a card never says 「你」. A description
// breaks between its phrases, after a 「，」 or a 「、」, and not inside one (spec §12: `break-keep`): at 320 to 390 px the month's broke inside
// 「幾個小時」.
const YEAR_DESCRIPTION = "找到你推，看看這一年播了幾個小時、最常幾點開台、最長連續開了幾天。";
const MONTH_DESCRIPTION = "找到你推，看看這個月播了幾個小時、最長連續開了幾天。";
const NO_MATCH = "找不到符合的 VTuber";

const EYEBROW = "text-[13px] font-semibold text-[#F9A8D4]";
const HEADING = "text-[32px] leading-tight font-black text-balance text-[#F8FAFC]";
const BAR = "block rounded-full bg-[rgba(255,255,255,0.10)]";
const BUTTON = "min-h-12 rounded-[28px] px-8 text-[15px] font-semibold bg-[#DB2777] text-white shadow-[0_10px_30px_rgba(219,39,119,0.45)]";
const CHIP = "min-h-11 rounded-[28px] border px-4 text-[14px] font-semibold";
const CHIP_ON = "border-[#DB2777] bg-[#DB2777] text-white";
const CHIP_OFF = "border-[rgba(255,255,255,0.18)] bg-[rgba(255,255,255,0.10)] text-[#F8FAFC]";

/**
 * What every state of the hub stands in: the night, and the row with the site's wordmark and the way to how the numbers are counted
 * (UI §9.3). The page scrolls inside the night, as the other recap pages do, so the stars stay where they are. Every link here, and in
 * the grid, is a plain <a>, so that it loads a page of its own (plan decision 14).
 */
function HubFrame({ children }: { children: ReactNode }) {
  return (
    <NightBackground className="fixed inset-0">
      <div className="relative h-full overflow-y-auto overscroll-y-contain">
        <main className="mx-auto w-full max-w-[520px] px-5 pb-16">
          <header className="mt-3 flex h-11 items-center justify-between gap-4">
            <a href="/" aria-label="timeline.oshi.tw 首頁" className="recap-gradient-text -my-3 inline-block py-3 text-xl font-black tracking-tight">
              timeline.oshi.tw
            </a>
            <a href="/recap/about" className="-my-3 inline-block py-3 text-[14px] font-semibold text-[#E2E8F0] underline-offset-4 hover:underline">
              統計方式
            </a>
          </header>
          {children}
        </main>
      </div>
    </NightBackground>
  );
}

/**
 * The page before the recaps are there (UI §5.1): the eyebrow, and two bars where the heading and the description will be, and 「載入中」
 * for the readers who cannot see them. Nothing spins or pulses. The exported page has it in its HTML.
 */
function HubSkeleton() {
  return (
    <HubFrame>
      <p className={`mt-8 ${EYEBROW}`}>直播回顧</p>
      <span aria-hidden="true" className={`mt-3 h-9 w-64 max-w-full ${BAR}`} />
      <span aria-hidden="true" className={`mt-4 h-4 w-full ${BAR}`} />
      <p role="status" className="sr-only">載入中</p>
    </HubFrame>
  );
}

function HubFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <HubFrame>
      <h1 className={`mt-8 ${HEADING}`}>直播回顧</h1>
      <p role="alert" className="mt-4 text-[17px] leading-relaxed font-semibold text-[#F8FAFC]">回顧暫時讀不到，請稍後再試</p>
      <button type="button" onClick={onRetry} className={`mt-6 ${BUTTON}`}>重試</button>
    </HubFrame>
  );
}

function HubEmpty() {
  return (
    <HubFrame>
      <h1 className={`mt-8 ${HEADING}`}>直播回顧</h1>
      <p className="mt-4 text-[15px] leading-relaxed text-[#E2E8F0]">還沒有公開的回顧。</p>
      <a href="/" className={`mt-6 inline-flex items-center justify-center ${BUTTON}`}>回到直播時間軸</a>
    </HubFrame>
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
  const searchId = useId();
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
    <HubFrame>
      <p className={`mt-8 ${EYEBROW}`}>直播回顧</p>
      <h1 className={`mt-2 ${HEADING}`}><NoBreakUnits text={words.title} /></h1>
      <p className="mt-3 text-[15px] leading-relaxed text-balance break-keep text-[#E2E8F0]">
        <NoBreakUnits text={words.isMonth ? MONTH_DESCRIPTION : YEAR_DESCRIPTION} />
      </p>
      {/* A note of facts joined by dots, so it is held phrase by phrase and balanced, as the notes of the cards are: a line breaks only after a dot. The pill of a
          year that stops early is longer than the line of a 320 px page, where a plain line left its last word alone. The pill is inline-flex, which would make each
          phrase a flex item of its own and drop the spaces between them, so its text is inside one span, which balances it. */}
      {coverage && (
        <p className="mt-4 inline-flex min-h-8 items-center rounded-[28px] border border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.06)] px-4 text-[13px] font-semibold text-[#CBD5E1]">
          <span className="text-balance">
            <NoBreakUnits text={coverage} phrases />
          </span>
        </p>
      )}

      <div role="group" aria-label="期間" className="mt-8 flex flex-wrap gap-2">
        {periods.map((candidate) => (
          <button
            key={candidate.id}
            type="button"
            aria-pressed={candidate.id === chosen.id}
            onClick={() => router.replace(`/recap?period=${candidate.id}`)}
            className={`${CHIP} ${candidate.id === chosen.id ? CHIP_ON : CHIP_OFF}`}
          >
            {candidate.label}
          </button>
        ))}
      </div>

      <div role="search" className="mt-6">
        <label htmlFor={searchId} className="block text-[13px] font-semibold text-[#CBD5E1]">找 VTuber</label>
        <input
          id={searchId}
          type="text"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          placeholder="名字、@handle 或團體"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="mt-2 h-12 w-full rounded-[16px] border border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.06)] px-4 text-base text-[#F8FAFC] placeholder:text-[#CBD5E1]"
        />
      </div>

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
    </HubFrame>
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

  if (!settled) return <HubSkeleton />;
  if (settled.kind === "error") {
    return <HubFailed onRetry={() => { setSettled(null); setAttempt((count) => count + 1); }} />;
  }
  if (settled.index.periods.length === 0) return <HubEmpty />;
  return <HubReady index={settled.index} snapshot={settled.snapshot} nowMs={settled.nowMs} requested={requested} />;
}

/**
 * The page of the hub, /recap (UI §9.3). The exported page holds only the skeleton: the recaps are published after the build, so the
 * hub reads them in the browser from the data host. `useSearchParams` reads the query in the browser too, so it sits inside a Suspense
 * boundary, as a static export needs.
 */
export default function RecapHub() {
  return (
    <Suspense fallback={<HubSkeleton />}>
      <HubLoader />
    </Suspense>
  );
}
