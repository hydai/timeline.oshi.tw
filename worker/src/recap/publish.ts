import { RECAP_INDEX_KEY, deleteRecapObjects, listRecapKeys, recapChannelKey, recapPeriodPrefix, writeRecapJson } from "../r2";
import type { Env } from "../types";
import { renderPublicDocument } from "./document";
import { parsePeriodId } from "./period";
import {
  deleteChannelResults, getPeriodRow, getPrefs, getResult, listPeriodRows, listPrefs, listResults, setPublishedAt,
  type ChannelPrefs,
} from "./store";
import type { Period, RecapDocument, RecapIndex } from "./types";

/*
 * What recaps are public (data doc §6.10 and §6.11): for each published period, one object per visible
 * channel in R2, and the index that lists them. D1 is the only source. It keeps every document whole,
 * and a channel's hidden cards are removed from the copy that is written out. A channel is visible
 * unless the operator holds it or it has opted out.
 *
 * A frozen period can be published, and so can an open year that is cut early (design 2026-12-14): one whose
 * stored documents all end on the last day of a month that is frozen, before the year's own last day. The documents
 * say what a period was counted for, and the index takes its dates from them, so an early year is listed as ending
 * at its cutoff and not on 12/31. The schedule is not read here: what is stored is what is public.
 */

/** The period is not in the state the operation needs, such as an open month being published. */
export class RecapStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RecapStateError";
  }
}

/** A channel with no preferences row is visible. */
function isVisible(prefs: ChannelPrefs | undefined): boolean {
  return prefs === undefined || (!prefs.hold && !prefs.optedOut);
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

interface PublicObject { key: string; document: RecapDocument }

/**
 * Makes a frozen period, or an open year cut early on the last day of a frozen month, public: writes the public copy of
 * every visible channel's document, and removes every other object under the period (a channel that is held now, or has
 * no result any more). The removals go first, so a write that fails leaves no object public that should not be. The first
 * publication time stays, since a republish is not a new publication. Returns what was written and removed.
 *
 * A frozen period passes. An open one passes only when `isEarlyCut` accepts the documents stored for it. They are read
 * once, before anything is written, so the documents that were judged are the ones that are made public. Any other open
 * period, and a period with no row, throws a `RecapStateError` and writes nothing. Publishing an open year leaves its
 * row open.
 *
 * A first publication that fails once it has started writing takes back what it wrote, so that nothing
 * stays public while D1 says the period is not. If taking it back fails too, each channel's next hold,
 * change of hidden cards or Twitch withdrawal still removes that channel's object, and unpublishing the
 * period removes them all. A republish that fails keeps its publication time and its objects.
 */
export async function publishPeriod(env: Env, periodId: string, nowIso: string): Promise<{ written: number; removed: number }> {
  const prefix = recapPeriodPrefix(periodId);
  const period = await getPeriodRow(env.DB, periodId);
  const results = await listResults(env.DB, periodId);
  const documents = results.map(({ document }) => document);
  if (period === null || (period.state === "open" && !(await isEarlyCut(env.DB, periodId, documents)))) {
    // Only an open year can be published before it freezes, so only its refusal says how.
    const how = period?.state === "open" && period.kind === "year"
      ? "; an open year needs documents that all end on the last day of a frozen month" : "";
    throw new RecapStateError(`recap period ${periodId} is not frozen, so it cannot be published${how}`);
  }

  const prefs = await listPrefs(env.DB);
  const objects: PublicObject[] = results
    .filter(({ channelId }) => isVisible(prefs.get(channelId)))
    .map(({ channelId, document }) => ({
      key: recapChannelKey(periodId, channelId),
      document: renderPublicDocument(document, prefs.get(channelId)?.hiddenCards ?? []),
    }));

  const keep = new Set(objects.map(({ key }) => key));
  const stale = (await listRecapKeys(env.DATA_PUBLIC, prefix)).filter((key) => !keep.has(key));
  await deleteRecapObjects(env.DATA_PUBLIC, stale);
  try {
    for (const { key, document } of objects) await writeRecapJson(env.DATA_PUBLIC, key, document);
    await setPublishedAt(env.DB, periodId, period.publishedAt ?? nowIso);
    await writeRecapIndex(env, nowIso);
  } catch (error) {
    if (period.publishedAt === null) await withdrawFailedPublication(env, periodId);
    throw error;
  }
  return { written: objects.length, removed: stale.length };
}

/**
 * Whether the documents stored for an open period are an early cut that may be public (design 2026-12-14): there is at
 * least one, they all end on the same day, that day is before the period's own last day and is the last day of its
 * month, and the row of that month is frozen, so the month the cut ends with is final. An open month never passes, since
 * its documents end on its own last day. The caller has checked that the period's row is open.
 */
async function isEarlyCut(db: D1Database, periodId: string, documents: RecapDocument[]): Promise<boolean> {
  const cut = documents[0]?.period.to;
  if (cut === undefined || documents.some(({ period }) => period.to !== cut)) return false;
  if (cut >= parsePeriodId(periodId).to) return false;
  const month = parsePeriodId(cut.slice(0, 7));
  return month.to === cut && (await getPeriodRow(db, month.id))?.state === "frozen";
}

/**
 * Takes back a first publication that failed: removes every object under the period, then marks it
 * unpublished. In that order, so that a reset that fails leaves D1 saying published with nothing public,
 * which the operator sees, and never the reverse. The removal is best effort: a failure is logged, and the
 * reset still runs. The caller passes its own error on.
 */
async function withdrawFailedPublication(env: Env, periodId: string): Promise<void> {
  try {
    await deleteRecapObjects(env.DATA_PUBLIC, await listRecapKeys(env.DATA_PUBLIC, recapPeriodPrefix(periodId)));
  } catch (error) {
    console.error(JSON.stringify({
      message: `recap publish failed, and removing its objects failed too; POST /recap/unpublish?period=${periodId} removes them`,
      period: periodId, error: messageOf(error),
    }));
  }
  await setPublishedAt(env.DB, periodId, null);
}

/** Takes a period off R2: removes every object under it, marks it unpublished and rewrites the index. */
export async function unpublishPeriod(env: Env, periodId: string, nowIso: string): Promise<{ removed: number }> {
  const keys = await listRecapKeys(env.DATA_PUBLIC, recapPeriodPrefix(periodId));
  await deleteRecapObjects(env.DATA_PUBLIC, keys);
  await setPublishedAt(env.DB, periodId, null);
  await writeRecapIndex(env, nowIso);
  return { removed: keys.length };
}

/**
 * Brings one channel's public objects in line with its preferences, in every period the table has. In a
 * published period the object is rewritten when the channel is visible and has a result there, and removed
 * otherwise. In any other period it is removed: none should be there, but a first publication that failed,
 * and could not take back what it wrote, leaves some behind. This is what a hold, a release, a change of
 * hidden cards and a Twitch withdrawal need. The index is rewritten while some period is published.
 */
export async function syncChannelPublication(env: Env, channelId: string, nowIso: string): Promise<void> {
  const rows = await listPeriodRows(env.DB);
  const prefs = await getPrefs(env.DB, channelId);
  const removals: string[] = [];
  const writes: PublicObject[] = [];
  for (const { periodId, publishedAt } of rows) {
    const key = recapChannelKey(periodId, channelId);
    const result = publishedAt !== null && isVisible(prefs) ? await getResult(env.DB, periodId, channelId) : null;
    if (result) writes.push({ key, document: renderPublicDocument(result.document, prefs.hiddenCards) });
    else removals.push(key);
  }
  await deleteRecapObjects(env.DATA_PUBLIC, removals);
  for (const { key, document } of writes) await writeRecapJson(env.DATA_PUBLIC, key, document);
  if (rows.some(({ publishedAt }) => publishedAt !== null)) await writeRecapIndex(env, nowIso);
}

/**
 * An opt-out: deletes the channel's stored results in every period, and its object in every period
 * the table has, published or not, so that none is left behind whatever a row says. Then the index is rewritten.
 */
export async function removeChannelRecaps(env: Env, channelId: string, nowIso: string): Promise<void> {
  const keys = (await listPeriodRows(env.DB)).map(({ periodId }) => recapChannelKey(periodId, channelId));
  await deleteChannelResults(env.DB, channelId);
  await deleteRecapObjects(env.DATA_PUBLIC, keys);
  await writeRecapIndex(env, nowIso);
}

type IndexPeriod = RecapIndex["periods"][number];

function byChannelId(a: { id: string }, b: { id: string }): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Latest end first, and on the same last day a year before the month that ends with it. */
function latestFirst(a: IndexPeriod, b: IndexPeriod): number {
  if (a.to !== b.to) return a.to < b.to ? 1 : -1;
  return Number(a.kind === "month") - Number(b.kind === "month");
}

/**
 * The period a period's stored documents were counted for: the id, kind and dates of the first document's `period`
 * block, or those the id names when the period has no document. `computePeriods` gives every document of a period the
 * same block, so the first speaks for all. An early year ends at its cutoff there, where its id says 12/31. The block's
 * `tz` and `state` are left out: they belong to the document, and the index lists a period by its dates alone.
 */
export function storedPeriod(periodId: string, documents: RecapDocument[]): Period {
  const counted = documents[0]?.period;
  if (counted === undefined) return parsePeriodId(periodId);
  const { id, kind, from, to } = counted;
  return { id, kind, from, to };
}

/**
 * Writes `index.json` from D1: the published periods with the dates their documents were counted for and the
 * rules they were computed under, and in each the visible channels that have a result, by channel id. The dates
 * are those of every document stored for the period, held or not, so a year whose channels are all held still ends
 * at its cutoff. It reads the results and the preferences, never R2, so it is right whatever happened to the objects.
 */
export async function writeRecapIndex(env: Env, nowIso: string): Promise<RecapIndex> {
  const prefs = await listPrefs(env.DB);
  const periods: IndexPeriod[] = [];
  for (const row of await listPeriodRows(env.DB)) {
    if (row.publishedAt === null) continue;
    // A period is computed before it can be published, and computing stores the rules: a frozen period was computed as it
    // froze, and an open year must have stored documents. A row without them is a broken invariant, not the state of a
    // period the caller named: a plain error, not a RecapStateError.
    if (row.rules === null) throw new Error(`recap period ${row.periodId} is published but has no stored rules`);
    const results = await listResults(env.DB, row.periodId);
    const channels = results
      .filter(({ channelId }) => isVisible(prefs.get(channelId)))
      .map(({ channelId, document }) => ({ id: channelId, displayName: document.channel.displayName }))
      .sort(byChannelId);
    const period = storedPeriod(row.periodId, results.map(({ document }) => document));
    periods.push({ ...period, publishedAt: row.publishedAt, rules: row.rules, channels });
  }
  const index: RecapIndex = { version: "1.0.0", generated_at: nowIso, periods: periods.sort(latestFirst) };
  await writeRecapJson(env.DATA_PUBLIC, RECAP_INDEX_KEY, index);
  return index;
}
