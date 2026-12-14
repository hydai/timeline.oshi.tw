import { listEnabledChannels } from "../db";
import { readSnapshot } from "../r2";
import { taipeiDate } from "../time";
import { acquireTwitchLease, releaseTwitchLease, renewTwitchLease } from "../twitch-db";
import type { Env, StreamRecord } from "../types";
import { indexRosterByYoutubeId, type TwVtuber } from "../twvtuber";
import type { RecapSchedule } from "./config";
import { computeChannelDocuments } from "./document";
import type { RecapOverrides } from "./overrides";
import { countedPeriod, isFreezeDue, listStartedPeriods, parsePeriodId, periodStartMs, RecapInputError } from "./period";
import { publishPeriod, syncChannelPublication } from "./publish";
import { IDS_PER_CALL, recheckPeriod, type RecheckResult } from "./recheck";
import {
  clearDirty, ensurePeriodRows, getPeriodRow, listDirty, listPeriodRows, listPrefs, listRecapNames, listResultPeriodIds,
  loadChannelRecapInput, markComputed, markPeriodsComputed, replaceResults, saveRecapNames, saveRecheckProgress,
} from "./store";
import type { Period, PeriodState, PeriodTarget, RecapDocument } from "./types";

/*
 * The recap's daily job (data doc §6.10) and the pieces the operator endpoints reuse. A run, under one lease:
 * recomputes the channels a Twitch consent withdrawal marked; refreshes the cached twvtuber names; rechecks and
 * freezes the periods that ended 72 hours ago; computes every open period's documents into D1, but a published one,
 * which only an early year can be, only in the run where it freezes; and publishes the months that froze in this run,
 * from a configured month on. Computing writes D1 only. R2 changes only when a period is published, or when a
 * withdrawal's recompute touches a published period.
 */

/** The lease every recap writer takes, so that a run, a recompute and the operator's changes never overlap. */
const RECAP_LOCK = "recap-lock";

export interface RecapDeps {
  fetchRoster: () => Promise<TwVtuber[]>;
  fetchVideoDetails: (ids: string[]) => Promise<StreamRecord[]>;
  now: () => string;
  overrides: RecapOverrides;
  schedule: RecapSchedule;
}

export interface PeriodReport {
  id: string;
  /** The period's state after the run. `frozen` only for a period that froze in this run. */
  state: PeriodState;
  /**
   * `computed`: not due yet. `kept`: not due yet, and published while open, so left as it was published. `rechecking`:
   * due, but the recheck has not covered it, or failed. `frozen`: it froze.
   */
  action: "computed" | "frozen" | "kept" | "rechecking";
  /** How many channels this run computed a document for in the period. */
  channels: number;
  published: boolean;
  /** What this run's recheck did, when the period was due. */
  recheck?: RecheckResult;
  /**
   * Why the recheck failed, and the period stays open; or why the automatic publication of a month that froze failed,
   * and the month stays frozen and unpublished until the operator publishes it.
   */
  error?: string;
}

export interface RecapRunReport {
  /** Another run held the lease, so this one did nothing. */
  busy: boolean;
  /** The roster was read and the names cached. */
  namesUpdated: boolean;
  /** The periods that were not frozen at the start of the run, years first. */
  periods: PeriodReport[];
}

/** What one recompute did. `done: false` means the recheck has not covered the period yet, and nothing was computed. */
export interface RecomputeReport {
  done: boolean;
  state: PeriodState;
  channels: number;
  published: boolean;
  recheck?: RecheckResult;
}

/** The recap lease ran out while its holder was running, and another writer has taken it since. */
export class RecapLeaseLostError extends Error {
  constructor() {
    super("the recap lease ran out and another writer took it; stopped before writing");
    this.name = "RecapLeaseLostError";
  }
}

/** The recap lease `withRecapLock` holds for `fn`. */
export interface RecapLease {
  /**
   * Extends the lease to its seconds from `nowIso`, or throws `RecapLeaseLostError` when another writer has taken it
   * since it ran out. A holder that waits on the network renews it before it writes: a lease that ran out while
   * nobody took it is renewed, and one that somebody took stops the holder before it writes over their changes.
   */
  renew(nowIso: string): Promise<void>;
}

/**
 * Runs `fn` while holding the recap lease, which expires after `seconds` if the run dies. Answers `"busy"`
 * without running `fn` when another holder has it. The lease is released when `fn` throws as well, unless
 * another holder has taken it by then: theirs is left alone.
 */
export async function withRecapLock<T>(env: Env, nowIso: string, seconds: number, fn: (lease: RecapLease) => Promise<T>): Promise<T | "busy"> {
  const owner = await acquireTwitchLease(env.DB, RECAP_LOCK, nowIso, seconds);
  if (owner === null) return "busy";
  const lease: RecapLease = {
    renew: async (now) => {
      if (!await renewTwitchLease(env.DB, RECAP_LOCK, owner, now, seconds)) throw new RecapLeaseLostError();
    },
  };
  try {
    return await fn(lease);
  } finally {
    await releaseTwitchLease(env.DB, RECAP_LOCK, owner);
  }
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

interface ResultRow { channelId: string; document: RecapDocument; anomalies: string[] }

/**
 * Computes the documents of `targets` for every enabled channel that has not opted out, and replaces the stored
 * results of those periods. `channelIds` limits the computation, and the replacement, to those channels. Returns
 * how many channels got a document in each period. The period rows must exist (`ensurePeriodRows`).
 *
 * An open year that the schedule's `earlyYears` lists is counted to its cutoff, and its documents carry that day as
 * the `to` of their period. Any other target is counted whole. The daily run, an operator's recompute and the recompute
 * after a Twitch withdrawal all come through here, so this is the one place the cutoff is applied. The results are
 * keyed by the period's id, which counting does not change.
 *
 * Every channel is loaded and computed before anything is stored, and an error from any of them rejects the
 * call. Do not catch it per channel: `replaceResults` removes the stored result of each in-scope channel that
 * has no new row, so a channel that failed and was skipped would lose the results it has.
 */
export async function computePeriods(
  env: Env,
  deps: RecapDeps,
  targets: PeriodTarget[],
  nowIso: string,
  channelIds?: string[],
): Promise<Map<string, number>> {
  if (targets.length === 0) return new Map();
  const counted = targets.map(({ period, state }): PeriodTarget => ({ period: countedPeriod(period, state, deps.schedule.earlyYears), state }));
  const channels = await listEnabledChannels(env.DB);
  const snapshot = await readSnapshot(env.DATA_PUBLIC);
  const names = await listRecapNames(env.DB);
  const prefs = await listPrefs(env.DB);
  const only = channelIds === undefined ? null : new Set(channelIds);
  const context = { cutoffDate: taipeiDate(Date.parse(nowIso)), overrides: deps.overrides, generatedAt: nowIso };

  const rows = new Map<string, ResultRow[]>(counted.map(({ period }) => [period.id, []]));
  for (const channel of channels) {
    const id = channel.channel_id;
    if ((only !== null && !only.has(id)) || prefs.get(id)?.optedOut) continue;
    const input = await loadChannelRecapInput(env.DB, channel, {
      snapshotChannel: snapshot?.channels[id], twvtuberName: names.get(id), overrides: deps.overrides,
    });
    const documents = computeChannelDocuments(input, counted, context);
    for (const { period } of counted) {
      const computed = documents.get(period.id);
      if (computed) rows.get(period.id)?.push({ channelId: id, document: computed.document, anomalies: computed.anomalies });
    }
  }

  const counts = new Map<string, number>();
  for (const { period } of counted) {
    const periodRows = rows.get(period.id) ?? [];
    await replaceResults(env.DB, period.id, periodRows, nowIso, channelIds ?? "all");
    counts.set(period.id, periodRows.length);
  }
  return counts;
}

/**
 * Caches the twvtuber name of each enabled channel the roster lists. A roster that cannot be read, or cannot
 * be saved, leaves the cached names as they are and does not fail the run (decision 1).
 */
async function refreshNames(env: Env, deps: RecapDeps, nowIso: string): Promise<boolean> {
  try {
    const roster = indexRosterByYoutubeId(await deps.fetchRoster());
    const names = (await listEnabledChannels(env.DB)).flatMap(({ channel_id: channelId }) => {
      const entry = roster.get(channelId);
      return entry ? [{ channelId, name: entry.name }] : [];
    });
    await saveRecapNames(env.DB, names, nowIso);
    return true;
  } catch (error) {
    console.warn(JSON.stringify({ message: "recap roster failed; keeping the cached names", error: messageOf(error) }));
    return false;
  }
}

/** Months from `autoPublishMonthsFrom` on publish when they freeze. Years are published by hand, and `null` turns this off. */
function publishesOnFreeze(period: Period, schedule: RecapSchedule): boolean {
  return period.kind === "month" && schedule.autoPublishMonthsFrom !== null && period.id >= schedule.autoPublishMonthsFrom;
}

/**
 * Recomputes each channel a Twitch consent withdrawal marked (decision 11) in every period where it already has a
 * stored result, each in the state the period's row has: a frozen period stays frozen, and an open one open. Then the
 * channel's public objects are brought in line in every published period, index included, and its mark is cleared
 * unless a withdrawal since has marked it again. The period rows are left alone: one channel was recomputed, not the
 * period. Must run under the recap lease. Returns how many channels it drained.
 *
 * Taking out Twitch data never adds a channel to a period it was not in, such as a month that froze, and perhaps was
 * published, before the channel joined. A result whose sessions were all on Twitch is deleted, since the recompute is
 * scoped to the channel. A channel with no stored result anywhere is not computed, but its objects are still brought
 * in line and its mark cleared.
 *
 * An error rejects the drain at the channel it was on, which stays marked for the next drain. `computePeriods` loads
 * and computes before it stores, so a channel that fails there keeps the results it had.
 */
async function drainDirty(env: Env, deps: RecapDeps, nowIso: string): Promise<number> {
  const dirty = await listDirty(env.DB);
  if (dirty.length === 0) return 0;
  const rows = await listPeriodRows(env.DB);
  for (const { channelId, marker } of dirty) {
    const stored = new Set(await listResultPeriodIds(env.DB, channelId));
    const targets: PeriodTarget[] = rows
      .filter(({ periodId }) => stored.has(periodId))
      .map(({ periodId, state }) => ({ period: parsePeriodId(periodId), state }));
    await computePeriods(env, deps, targets, nowIso, [channelId]);
    await syncChannelPublication(env, channelId, nowIso);
    await clearDirty(env.DB, channelId, marker);
  }
  return dirty.length;
}

/** A period that is open at the start of the run, and whether it is published then, which only an early year can be. */
interface OpenPeriod { period: Period; report: PeriodReport; published: boolean }

async function runLocked(env: Env, deps: RecapDeps, now: string, lease: RecapLease): Promise<RecapRunReport> {
  const { schedule } = deps;
  const nowMs = Date.parse(now);
  await drainDirty(env, deps, now);
  const namesUpdated = await refreshNames(env, deps, now);

  const periods = listStartedPeriods(nowMs, schedule);
  await ensurePeriodRows(env.DB, periods);
  const rows = new Map((await listPeriodRows(env.DB)).map((row) => [row.periodId, row]));

  // A period that is due freezes once its recheck has covered it. The recheck spends one budget for the whole
  // run, in period order, and a failed call ends the YouTube calls of the run: the next period would fail too.
  let callsLeft = schedule.recheckMaxCallsPerRun;
  const open: OpenPeriod[] = [];
  for (const period of periods) {
    const row = rows.get(period.id);
    if (row?.state === "frozen") continue;
    const published = row !== undefined && row.publishedAt !== null;
    const report: PeriodReport = { id: period.id, state: "open", action: published ? "kept" : "computed", channels: 0, published: false };
    if (isFreezeDue(period, nowMs, schedule.freezeAfterHours)) {
      report.action = "rechecking";
      try {
        const recheck = await recheckPeriod(env.DB, deps.fetchVideoDetails, period, now, callsLeft);
        callsLeft -= Math.ceil(recheck.checked / IDS_PER_CALL);
        report.recheck = recheck;
        if (recheck.done) {
          report.state = "frozen";
          report.action = "frozen";
        }
      } catch (error) {
        report.error = messageOf(error);
        callsLeft = 0;
        console.warn(JSON.stringify({ message: "recap recheck failed; the period stays open", period: period.id, error: report.error }));
      }
    }
    open.push({ period, report, published });
  }

  // The roster and the recheck wait on the network, for as long as it takes, and the lease can run out meanwhile.
  // What follows is D1 and R2 only, well within the renewed lease, and none of it runs if another writer took it.
  await lease.renew(deps.now());
  // A published period changes only when it is published again, when a Twitch withdrawal recomputes a channel or when a
  // preference changes. So a published open one is computed only in the run where it freezes, whole: until then the run
  // leaves its results and its row, rules included, as they are, and adds no channel that joined since.
  const computing = open.filter(({ report, published }) => !published || report.state === "frozen");
  const counts = await computePeriods(env, deps, computing.map(({ period, report }) => ({ period, state: report.state })), now);
  // One batch: every period computed is marked or none is. A failure rejects the run before any period has frozen, and
  // the next run, which still finds them open, freezes them again.
  await markPeriodsComputed(env.DB, computing.map(({ period, report }) => ({ periodId: period.id, state: report.state })), now);
  for (const { period, report } of computing) report.channels = counts.get(period.id) ?? 0;

  // Only a period that froze in this run: a frozen one is skipped above, so an operator's unpublish stays. For the same
  // reason no later run retries a publication that fails, so a failure is logged with its remedy, and the run goes on.
  for (const { period, report } of open) {
    if (report.state !== "frozen" || !publishesOnFreeze(period, schedule)) continue;
    try {
      await publishPeriod(env, period.id, now);
      report.published = true;
    } catch (error) {
      report.error = messageOf(error);
      console.error(JSON.stringify({
        message: `recap automatic publish failed; publish it with POST /recap/publish?period=${period.id}`,
        period: period.id, error: report.error,
      }));
    }
  }
  return { busy: false, namesUpdated, periods: open.map(({ report }) => report) };
}

/**
 * The run's one log line: whether it was busy, whether the names were cached, and each period's action (`computed`,
 * `kept`, `rechecking` or `frozen`), state, recheck counts, publication and error. A field a period does not have is
 * left out.
 */
function logRun(report: RecapRunReport): void {
  const periods = report.periods.map(({ id, action, state, recheck, published, error }) => (
    { id, action, state, checked: recheck?.checked, missing: recheck?.missing, published, error }
  ));
  console.log(JSON.stringify({ message: "recap run", busy: report.busy, namesUpdated: report.namesUpdated, periods }));
}

/**
 * The daily run (04:40 Taipei), under the recap lease: first the channels a Twitch consent withdrawal marked, then
 * names, then the freeze (recheck, 72 hours after the period ends), then the open periods' documents, then the
 * publication of the months that froze. A frozen period is not touched again, nor a published open one, an early year,
 * before the run where it freezes, except for a marked channel. A failed recheck keeps its period open, and a failed
 * automatic publication leaves its month frozen and unpublished, for the operator to publish: both are in the report,
 * and the run goes on. Any other error rejects the run, and the next run starts over. Answers `busy` when another run
 * holds the lease. Every run that returns logs one line, a busy one too.
 */
export async function runRecapJob(env: Env, deps: RecapDeps): Promise<RecapRunReport> {
  const now = deps.now();
  const report = await withRecapLock(env, now, deps.schedule.lockSeconds, (lease) => runLocked(env, deps, now, lease));
  const result: RecapRunReport = report === "busy" ? { busy: true, namesUpdated: false, periods: [] } : report;
  logRun(result);
  return result;
}

/**
 * The recompute after a Twitch consent withdrawal, for the `/twitch/history` request and the five-minute cron. With
 * nothing marked it costs one D1 read and takes no lease. Otherwise it drains the marked channels under the recap
 * lease, and `pending` is how many are still marked afterwards, read again, so a channel that a withdrawal marked
 * again during the drain counts. When another holder has the lease, nothing is drained and every marked channel is
 * pending. An error from the drain rejects the call, and the channel it was on stays marked.
 *
 * A call that processed channels, or left some pending, logs one line with the two counts. An idle one logs nothing,
 * since the five-minute cron calls it.
 */
export async function processRecapDirty(env: Env, deps: RecapDeps): Promise<{ processed: number; pending: number }> {
  const dirty = await listDirty(env.DB);
  if (dirty.length === 0) return { processed: 0, pending: 0 };
  const now = deps.now();
  const processed = await withRecapLock(env, now, deps.schedule.lockSeconds, () => drainDirty(env, deps, now));
  const result = processed === "busy"
    ? { processed: 0, pending: dirty.length }
    : { processed, pending: (await listDirty(env.DB)).length };
  if (result.processed > 0 || result.pending > 0) {
    console.log(JSON.stringify({ message: "recap recompute after a Twitch withdrawal", ...result }));
  }
  return result;
}

/** Refuses a period the recap has no use for: one before the first year or month, or one that has not started. */
function assertRecomputable(period: Period, nowMs: number, schedule: RecapSchedule): void {
  const first = period.kind === "year" ? String(schedule.firstYear) : schedule.firstMonth;
  if (period.id < first) throw new RecapInputError(`Period ${period.id} is before the first recap ${period.kind}, ${first}`);
  if (periodStartMs(period) > nowMs) throw new RecapInputError(`Period ${period.id} has not started yet`);
}

/**
 * Recomputes one period for every channel, in the state the period is in: a frozen period stays frozen, and an
 * open one open, whatever the date. A published period is published again, so that its objects match. With
 * `recheck`, it first asks YouTube again about the period's videos, within one run's call budget, and returns
 * `done: false` without computing while that recheck is unfinished. Call it again to go on from the saved cursor.
 * A recheck with no saved cursor starts at the first id. Throws `RecapInputError` for a period the recap does not have,
 * and `RecapLeaseLostError`, before computing, when the lease ran out during the recheck and another writer took it.
 */
export async function recomputePeriod(
  env: Env,
  deps: RecapDeps,
  periodId: string,
  opts: { recheck: boolean },
): Promise<RecomputeReport | "busy"> {
  const now = deps.now();
  const period = parsePeriodId(periodId);
  assertRecomputable(period, Date.parse(now), deps.schedule);

  return withRecapLock(env, now, deps.schedule.lockSeconds, async (lease) => {
    await ensurePeriodRows(env.DB, [period]);
    const row = await getPeriodRow(env.DB, period.id);
    if (row === null) throw new Error(`recap period ${period.id} has no row after ensurePeriodRows`);
    const published = row.publishedAt !== null;

    let recheck: RecheckResult | undefined;
    if (opts.recheck) {
      // Resetting an unfinished recheck would send a recheck larger than one run's budget back to its start every time.
      if (row.recheckCursor === null) await saveRecheckProgress(env.DB, period.id, null, null);
      recheck = await recheckPeriod(env.DB, deps.fetchVideoDetails, period, now, deps.schedule.recheckMaxCallsPerRun);
      if (!recheck.done) return { done: false, state: row.state, channels: 0, published, recheck };
      // The recheck waited on YouTube, and the lease can have run out meanwhile: see `runLocked`.
      await lease.renew(deps.now());
    }

    const counts = await computePeriods(env, deps, [{ period, state: row.state }], now);
    await markComputed(env.DB, period.id, row.state, now);
    if (published) await publishPeriod(env, period.id, now);
    return { done: true, state: row.state, channels: counts.get(period.id) ?? 0, published, ...(recheck ? { recheck } : {}) };
  });
}
