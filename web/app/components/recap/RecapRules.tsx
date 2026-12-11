"use client";

import { useEffect, useState, type ReactNode } from "react";
import { NoBreakUnits } from "@/app/components/recap/NoBreakUnits";
import { fetchRecapIndex, RECAP_BASE_URL, recapIndexUrl } from "@/lib/recap/data";
import { formatCount, tenthsWords } from "@/lib/recap/format";
import type { BadgeId, RecapPeriod, RecapRulesSnapshot } from "@/lib/recap/types";
import { periodWords, type PeriodWords } from "@/lib/recap/views/context";
import { badgeItem } from "@/lib/recap/views/labels";
import { CADENCE_NAMES, TIME_AXIS_NAMES } from "@/lib/recap/views/title";

// The two sections of /recap/about that carry thresholds (UI §9.4, data §6.4): 型態 and 成就. index.json records the rules each period was
// computed under, so these sections state what the cards were judged by and follow a rule when it changes. They start from the periods the
// build knew, which the page reads and hands down, so that the thresholds are in the exported HTML and a link to #badges lands on the list
// and not on bars that the list then pushes down. After mount the browser asks the data host, since a recap may be published after the build.
// The rest of the page is plain copy, and is in the exported HTML as well.

// The text balances its lines, as the rest of the page does (spec §12, L340), so that none of them ends on one or two characters; a list hands
// `text-wrap` down to its items, and each line holds its numbers to their units (NoBreakUnits).
const BODY = "text-[15px] leading-relaxed text-balance text-text-primary";
// Chromium balances a block of six lines or fewer and leaves a longer one as it is. The first line of 型態 runs to 8 lines at 360 px (7 at 390), the
// one block of the page that does, so it is `text-pretty` instead: its own `text-wrap` over the list's, which avoids a short last line where it can.
// A last line of two characters is still possible at some lengths: this copy's last line holds 10, 15 and 10 characters at 360, 375 and 390 px, as
// measured, and has to be measured again if the copy changes.
const PRETTY = "text-pretty";
const BAR = "mt-3 block h-4 rounded-full bg-[var(--border-default)]";
const RETRY = "mt-4 min-h-12 rounded-pill bg-[var(--bg-surface-muted)] px-6 text-sm font-semibold text-text-primary hover:bg-[var(--bg-popover-hover)] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent-pink";

/** What of a period these sections read: which period it is and the rules it was computed under. The periods of the live index have more, and fit. */
type RulesPeriod = Pick<RecapPeriod, "id" | "kind" | "from" | "to" | "rules">;

/** The index lists the newest period first, a year before the months it ends with: the newest year is the first year, and with no year the newest period is the first. */
const newest = (periods: RulesPeriod[]): RulesPeriod | undefined => periods.find((period) => period.kind === "year") ?? periods[0];

/** A share as the whole percent the Worker's rules are written in: 0.15 → 「15%」. */
const percent = (share: number): string => `${Math.round(share * 100)}%`;

/** 「500 小時、1,000 小時」: every number with its unit, joined with 「、」. */
const list = (values: readonly number[], unit: string): string => values.map((value) => `${formatCount(value)} ${unit}`).join("、");

/** Where the line of 時段 is among the lines of `archetypeLines`: the one that runs past six lines (PRETTY). */
const TIME_LINE = 0;

/**
 * The four lines of 型態 (Appendix A). The rules carry the thresholds but not the hours of the four bands or the order they are judged in (the
 * Worker's RECAP_RULES.bands and timeAxisOrder), so those are copy. `minDays` is days: it is written as weeks when it is whole weeks.
 */
function archetypeLines({ archetype }: RecapRulesSnapshot): string[] {
  const { time, cadence, minDays, minSessions, karaokeShare } = archetype;
  const { morning, afternoon, prime, night, allday } = TIME_AXIS_NAMES;
  const least = minDays % 7 === 0 ? `${minDays / 7} 週` : `${minDays} 天`;
  return [
    `時段：${morning}是 5 點到 12 點，${afternoon}是 12 點到 18 點，${prime}是 18 點到 23 點，${night}是 23 點到清晨 5 點。`
      + `每場播出的時數會分到它跨過的每個時段，再依序看${morning} ${percent(time.morning)} 以上、${night} ${percent(time.night)} 以上、`
      + `${afternoon} ${percent(time.afternoon)} 以上、${prime} ${percent(time.prime)} 以上，先符合的就是那個時段，都不符合的是${allday}。`,
    `節奏：每週平均 ${cadence.high} 場以上是${CADENCE_NAMES.high}，${cadence.steady} 場以上是${CADENCE_NAMES.steady}，其餘是${CADENCE_NAMES.casual}。`,
    `歌回系：歌回佔${tenthsWords(karaokeShare)}以上。`,
    `只看兩個平台都有資料的那段期間，而且至少 ${least}、${minSessions} 場才判定。`,
  ];
}

/**
 * The ten lines of 成就 (Appendix A). A list of thresholds is each number with its unit, and the label of the badge is said once before the list.
 * The four badges whose names depend on no number are named by `badgeItem`, as on the cards, and it words two of them (雙平台 and 跨年直播) as well.
 * None of those words depends on the tier, so any tier will do.
 */
function badgeLines(rules: RecapRulesSnapshot, words: PeriodWords): string[] {
  const { badges, lifetime } = rules;
  const fixed = (id: BadgeId) => badgeItem({ id, tier: 1, value: null, from: null, to: null }, rules, words);
  const dual = fixed("dualPlatform");
  const newYear = fixed("newYear");
  return [
    `時數：${list(badges.hours, "小時")}`,
    `開台天數：開台 ${list(badges.activeDays, "天")}`,
    `連續開台：連續 ${list(badges.streak, "天")}`,
    `耐久：一場播滿 ${formatCount(badges.marathonHours)} 小時`,
    `歌回：歌回 ${list(badges.karaoke, "場")}`,
    `${dual.name}：${dual.description}`,
    `${fixed("anniversary").name}：出道週年那天有開台`,
    `${newYear.name}：${newYear.description}`,
    `${fixed("debut").name}：這一年出道`,
    `累計：在 timeline 上累計 ${list(lifetime.sessions, "場")}，或 ${list(lifetime.hours, "小時")}`,
  ];
}

/** The rules the sections list, and the words of the period they are the rules of. */
interface Thresholds { rules: RecapRulesSnapshot; words: PeriodWords }

/** The newest year's, or the newest period's while there is no year; null when there is no period. */
function thresholdsOf(periods: RulesPeriod[]): Thresholds | null {
  const period = newest(periods);
  return period ? { rules: period.rules, words: periodWords(period) } : null;
}

/** What a read of the index ended in: thresholds to list, no period to take them from, or an index that could not be read. */
type Settled = ({ kind: "ready" } & Thresholds) | { kind: "empty" } | { kind: "error" };

/**
 * The thresholds the data host's index gives. It rejects when the index cannot be read, and 404 is the state of nothing published (an empty
 * index). A retry asks the data host, whatever the browser kept.
 */
async function load(force: boolean): Promise<Settled> {
  const index = await fetchRecapIndex(recapIndexUrl(RECAP_BASE_URL), force ? { force: true } : undefined);
  const thresholds = thresholdsOf(index.periods);
  return thresholds ? { kind: "ready", ...thresholds } : { kind: "empty" };
}

/**
 * What the sections show. The data host's thresholds, once it lists a period. Until then, and when it lists none or cannot be asked, those of
 * the build, for what the build knew of the rules is no less true because of that. Only with nothing from the build is it what the read of the
 * data host ended in: under way (null), no period, or not readable.
 */
function shown(built: Thresholds | null, live: Settled | null): Settled | null {
  if (live?.kind === "ready") return live;
  return built ? { kind: "ready", ...built } : live;
}

/** `joined` sets a section close under the one before it, instead of a section apart. */
function RulesSection({ id, title, joined = false, children }: { id: string; title: string; joined?: boolean; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={joined ? "mt-3" : "mt-8"}>
      <h2 id={`${id}-title`} className="text-base font-bold text-text-primary">{title}</h2>
      {children}
    </section>
  );
}

/** `pretty` are the places of the lines that run past six lines, which are wrapped pretty and not balanced like the rest. */
function Lines({ lines, pretty = [] }: { lines: string[]; pretty?: readonly number[] }) {
  return (
    <ul className={`mt-3 list-disc space-y-2 pl-5 ${BODY}`}>
      {lines.map((line, at) => <li key={line} className={pretty.includes(at) ? PRETTY : undefined}><NoBreakUnits text={line} /></li>)}
    </ul>
  );
}

/** Three bars where the lines will be. Nothing spins or pulses. */
function Bars() {
  return (
    <>
      <span aria-hidden="true" className={`${BAR} w-full`} />
      <span aria-hidden="true" className={`${BAR} w-full`} />
      <span aria-hidden="true" className={`${BAR} w-2/3`} />
    </>
  );
}

function ArchetypeBody({ settled }: { settled: Settled | null }) {
  if (!settled) return <Bars />;
  return settled.kind === "ready" ? <Lines lines={archetypeLines(settled.rules)} pretty={[TIME_LINE]} /> : null;
}

/**
 * The two sections stand or fall together. While there are no thresholds to list, that is said once, under the last of them; 型態 keeps its
 * heading, which is the anchor the cards link to.
 */
function BadgesBody({ settled, onRetry }: { settled: Settled | null; onRetry: () => void }) {
  if (!settled) {
    return (
      <>
        <Bars />
        <p role="status" className="sr-only">載入中</p>
      </>
    );
  }
  switch (settled.kind) {
    case "ready":
      return (
        <>
          <p className={`mt-3 ${BODY}`}><NoBreakUnits text="每種成就只列最高的一級：" /></p>
          <Lines lines={badgeLines(settled.rules, settled.words)} />
        </>
      );
    case "empty":
      return <p className={`mt-3 ${BODY}`}>回顧公開之後，這裡會列出門檻。</p>;
    case "error":
      return (
        <>
          <p role="alert" className={`mt-3 ${BODY}`}>門檻暫時讀不到</p>
          <button type="button" onClick={onRetry} className={RETRY}>重試</button>
        </>
      );
  }
}

/**
 * 型態 and 成就, with the thresholds the newest published period was computed under: those of `builtPeriods`, the periods the build knew, on
 * the first render and so in the exported HTML, and then the data host's. The two sections are there, with their anchors, in every state.
 */
export default function RecapRules({ builtPeriods }: { builtPeriods: RulesPeriod[] }) {
  const [attempt, setAttempt] = useState(0);
  const [live, setLive] = useState<Settled | null>(null);

  useEffect(() => {
    let current = true;
    load(attempt > 0).then(
      (next) => { if (current) setLive(next); },
      () => { if (current) setLive({ kind: "error" }); },
    );
    return () => {
      current = false;
    };
  }, [attempt]);

  const settled = shown(thresholdsOf(builtPeriods), live);
  // With no thresholds the two headings stand together over the one thing that is said of both.
  const noThresholds = settled?.kind === "empty" || settled?.kind === "error";
  return (
    <>
      <RulesSection id="archetype" title="型態">
        <ArchetypeBody settled={settled} />
      </RulesSection>
      <RulesSection id="badges" title="成就" joined={noThresholds}>
        <BadgesBody settled={settled} onRetry={() => { setLive(null); setAttempt((count) => count + 1); }} />
      </RulesSection>
    </>
  );
}
