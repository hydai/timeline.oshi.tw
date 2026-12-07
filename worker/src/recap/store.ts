import { taipeiDate } from "../time";
import type { ChannelRow, SnapshotChannel } from "../types";
import { rulesSnapshot } from "./config";
import type { RecapOverrides } from "./overrides";
import type {
  CardId, ChannelRecapInput, Period, PeriodKind, PeriodState, RecapDocument, RecapRecord, RecapRulesSnapshot,
} from "./types";

/*
 * Recap state in D1 (data doc §6.10 and §6.11): the periods and their states, the computed
 * documents, the operator's per-channel preferences and the cached twvtuber names, and the reads
 * that load one channel's history for the compute core. JSON columns are parsed on read and
 * stringified on write, and the snake_case columns are the camelCase fields here.
 */

// A batch is one subrequest, but an unbounded one risks D1's limits (the same cap as db.ts).
const BATCH_CHUNK_SIZE = 100;
// A computed document is about 3 KB, so a smaller batch keeps each round-trip modest.
const RESULT_BATCH_SIZE = 50;

async function runBatched(db: D1Database, statements: D1PreparedStatement[], size: number): Promise<void> {
  for (let i = 0; i < statements.length; i += size) await db.batch(statements.slice(i, i + size));
}

export interface PeriodRow {
  periodId: string;
  kind: PeriodKind;
  state: PeriodState;
  /** The thresholds the last computation used. */
  rules: RecapRulesSnapshot | null;
  computedAt: string | null;
  /** When the period first froze. It does not move when a frozen period is recomputed. */
  frozenAt: string | null;
  /** `null` while unpublished. */
  publishedAt: string | null;
  /** The last YouTube id the pre-freeze recheck covered. */
  recheckCursor: string | null;
  /** Set once the recheck has covered every id. */
  recheckedAt: string | null;
}

interface PeriodDbRow {
  period_id: string; kind: PeriodKind; state: PeriodState; rules: string | null; computed_at: string | null;
  frozen_at: string | null; published_at: string | null; recheck_cursor: string | null; rechecked_at: string | null;
}

const SELECT_PERIODS = `SELECT period_id, kind, state, rules, computed_at, frozen_at, published_at, recheck_cursor, rechecked_at
  FROM recap_periods`;

function toPeriodRow(row: PeriodDbRow): PeriodRow {
  return {
    periodId: row.period_id,
    kind: row.kind,
    state: row.state,
    rules: row.rules === null ? null : (JSON.parse(row.rules) as RecapRulesSnapshot),
    computedAt: row.computed_at,
    frozenAt: row.frozen_at,
    publishedAt: row.published_at,
    recheckCursor: row.recheck_cursor,
    recheckedAt: row.rechecked_at,
  };
}

/** Adds a row, open and never computed, for each period that has none. Rows that exist are not touched. */
export async function ensurePeriodRows(db: D1Database, periods: Period[]): Promise<void> {
  await runBatched(
    db,
    periods.map((p) => db.prepare(`INSERT INTO recap_periods (period_id, kind) VALUES (?1, ?2) ON CONFLICT(period_id) DO NOTHING`).bind(p.id, p.kind)),
    BATCH_CHUNK_SIZE,
  );
}

export async function getPeriodRow(db: D1Database, periodId: string): Promise<PeriodRow | null> {
  const row = await db.prepare(`${SELECT_PERIODS} WHERE period_id = ?1`).bind(periodId).first<PeriodDbRow>();
  return row && toPeriodRow(row);
}

/** Every period row, in period id order. */
export async function listPeriodRows(db: D1Database): Promise<PeriodRow[]> {
  const { results } = await db.prepare(`${SELECT_PERIODS} ORDER BY period_id`).all<PeriodDbRow>();
  return results.map(toPeriodRow);
}

const MARK_COMPUTED_SQL = `UPDATE recap_periods
  SET rules = ?2, computed_at = ?3, state = ?4,
      frozen_at = CASE WHEN ?4 = 'frozen' THEN COALESCE(frozen_at, ?3) ELSE NULL END
  WHERE period_id = ?1`;

/**
 * Records a computation: the state it was computed for, when, and under which rules. The time a
 * period froze is the first time it was computed as frozen, so a recompute keeps it, and a period
 * computed as open has none. The publication and recheck columns are not touched. The period row
 * must exist (`ensurePeriodRows`).
 */
export async function markComputed(db: D1Database, periodId: string, state: PeriodState, nowIso: string): Promise<void> {
  await db.prepare(MARK_COMPUTED_SQL).bind(periodId, JSON.stringify(rulesSnapshot()), nowIso, state).run();
}

/**
 * `markComputed` for several periods, in one `db.batch`: they all change or none does, so a caller
 * that fails here has frozen nothing, and can mark them all again. One batch, not chunks of 100,
 * since chunks would not be atomic; a daily run marks only the handful of periods that are open.
 */
export async function markPeriodsComputed(db: D1Database, periods: { periodId: string; state: PeriodState }[], nowIso: string): Promise<void> {
  if (periods.length === 0) return;
  const rules = JSON.stringify(rulesSnapshot());
  await db.batch(periods.map(({ periodId, state }) => db.prepare(MARK_COMPUTED_SQL).bind(periodId, rules, nowIso, state)));
}

/** `null` marks the period unpublished. Whether a period may be published is the publisher's rule, not the store's. */
export async function setPublishedAt(db: D1Database, periodId: string, publishedAt: string | null): Promise<void> {
  await db.prepare(`UPDATE recap_periods SET published_at = ?2 WHERE period_id = ?1`).bind(periodId, publishedAt).run();
}

/** Saves how far the pre-freeze recheck has got: the last id it covered, and when it finished. */
export async function saveRecheckProgress(
  db: D1Database,
  periodId: string,
  cursor: string | null,
  recheckedAt: string | null,
): Promise<void> {
  await db
    .prepare(`UPDATE recap_periods SET recheck_cursor = ?2, rechecked_at = ?3 WHERE period_id = ?1`)
    .bind(periodId, cursor, recheckedAt)
    .run();
}

export interface ResultRow {
  periodId: string;
  channelId: string;
  /** The whole document, before the channel's hidden cards are removed. */
  document: RecapDocument;
  /** Ids of the records the rules could not place, for the operator to check. */
  anomalies: string[];
  computedAt: string;
}

interface ResultDbRow { period_id: string; channel_id: string; document: string; anomalies: string; computed_at: string }

const SELECT_RESULTS = `SELECT period_id, channel_id, document, anomalies, computed_at FROM recap_results`;

function toResultRow(row: ResultDbRow): ResultRow {
  return {
    periodId: row.period_id,
    channelId: row.channel_id,
    document: JSON.parse(row.document) as RecapDocument,
    anomalies: JSON.parse(row.anomalies) as string[],
    computedAt: row.computed_at,
  };
}

const UPSERT_RESULT_SQL = `INSERT INTO recap_results (period_id, channel_id, document, anomalies, computed_at)
  VALUES (?1, ?2, ?3, ?4, ?5)
  ON CONFLICT(period_id, channel_id) DO UPDATE SET
    document = excluded.document, anomalies = excluded.anomalies, computed_at = excluded.computed_at`;

/**
 * Saves a period's results, then deletes the period's rows for channels that are in `scope` but
 * got no row now. The scope is `"all"`, which is every channel, or the list of channels this
 * computation covered, so a recompute of some channels cannot remove the others. A given row is
 * saved whether or not it is in the scope.
 *
 * The rows go in batches of at most 50 statements. The channel ids reach the delete as one JSON
 * array and not as one parameter each, because D1 allows only 100 bound parameters in a query.
 */
export async function replaceResults(
  db: D1Database,
  periodId: string,
  rows: { channelId: string; document: RecapDocument; anomalies: string[] }[],
  nowIso: string,
  scope: "all" | string[],
): Promise<void> {
  await runBatched(
    db,
    rows.map((row) => db.prepare(UPSERT_RESULT_SQL).bind(periodId, row.channelId, JSON.stringify(row.document), JSON.stringify(row.anomalies), nowIso)),
    RESULT_BATCH_SIZE,
  );
  const kept = JSON.stringify(rows.map((row) => row.channelId));
  if (scope === "all") {
    await db
      .prepare(`DELETE FROM recap_results WHERE period_id = ?1 AND channel_id NOT IN (SELECT value FROM json_each(?2))`)
      .bind(periodId, kept)
      .run();
  } else if (scope.length > 0) {
    await db
      .prepare(
        `DELETE FROM recap_results
         WHERE period_id = ?1 AND channel_id IN (SELECT value FROM json_each(?2)) AND channel_id NOT IN (SELECT value FROM json_each(?3))`,
      )
      .bind(periodId, JSON.stringify(scope), kept)
      .run();
  }
}

/** A period's results, in channel id order. */
export async function listResults(db: D1Database, periodId: string): Promise<ResultRow[]> {
  const { results } = await db.prepare(`${SELECT_RESULTS} WHERE period_id = ?1 ORDER BY channel_id`).bind(periodId).all<ResultDbRow>();
  return results.map(toResultRow);
}

export async function getResult(db: D1Database, periodId: string, channelId: string): Promise<ResultRow | null> {
  const row = await db.prepare(`${SELECT_RESULTS} WHERE period_id = ?1 AND channel_id = ?2`).bind(periodId, channelId).first<ResultDbRow>();
  return row && toResultRow(row);
}

/** The ids of the periods where the channel has a stored result, in period id order. */
export async function listResultPeriodIds(db: D1Database, channelId: string): Promise<string[]> {
  const { results } = await db.prepare(`SELECT period_id FROM recap_results WHERE channel_id = ?1 ORDER BY period_id`).bind(channelId).all<{ period_id: string }>();
  return results.map((row) => row.period_id);
}

/** Removes a channel's results from every period (an opt-out). */
export async function deleteChannelResults(db: D1Database, channelId: string): Promise<void> {
  await db.prepare(`DELETE FROM recap_results WHERE channel_id = ?1`).bind(channelId).run();
}

/** What the operator set for a channel (data doc §6.11). A channel with no row is visible, with every card. */
export interface ChannelPrefs {
  channelId: string;
  /** Not public for now: the results stay in D1 and the public objects are removed. */
  hold: boolean;
  /** Out for good: the results and the public objects are deleted. */
  optedOut: boolean;
  /** Cards left out of the public copy of a document. */
  hiddenCards: CardId[];
}

interface PrefsDbRow { channel_id: string; hold: number; opted_out: number; hidden_cards: string }

const SELECT_PREFS = `SELECT channel_id, hold, opted_out, hidden_cards FROM recap_channel_prefs`;

function toPrefs(row: PrefsDbRow): ChannelPrefs {
  return {
    channelId: row.channel_id,
    hold: row.hold === 1,
    optedOut: row.opted_out === 1,
    hiddenCards: JSON.parse(row.hidden_cards) as CardId[],
  };
}

/** The channel's preferences, or the defaults when it has no row. */
export async function getPrefs(db: D1Database, channelId: string): Promise<ChannelPrefs> {
  const row = await db.prepare(`${SELECT_PREFS} WHERE channel_id = ?1`).bind(channelId).first<PrefsDbRow>();
  return row ? toPrefs(row) : { channelId, hold: false, optedOut: false, hiddenCards: [] };
}

/** Every channel that has a row, by channel id. */
export async function listPrefs(db: D1Database): Promise<Map<string, ChannelPrefs>> {
  const { results } = await db.prepare(SELECT_PREFS).all<PrefsDbRow>();
  return new Map(results.map((row) => [row.channel_id, toPrefs(row)]));
}

/** Writes all of a channel's preferences. The channel must be tracked (the row references `channels`). */
export async function savePrefs(db: D1Database, prefs: ChannelPrefs, nowIso: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO recap_channel_prefs (channel_id, hold, opted_out, hidden_cards, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(channel_id) DO UPDATE SET
         hold = excluded.hold, opted_out = excluded.opted_out, hidden_cards = excluded.hidden_cards, updated_at = excluded.updated_at`,
    )
    .bind(prefs.channelId, prefs.hold ? 1 : 0, prefs.optedOut ? 1 : 0, JSON.stringify(prefs.hiddenCards), nowIso)
    .run();
}

/** Caches twvtuber names, so a recompute needs no network (decision 12). Every channel must be tracked. */
export async function saveRecapNames(db: D1Database, names: { channelId: string; name: string }[], nowIso: string): Promise<void> {
  await runBatched(
    db,
    names.map(({ channelId, name }) => db
      .prepare(
        `INSERT INTO recap_names (channel_id, twvtuber_name, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(channel_id) DO UPDATE SET twvtuber_name = excluded.twvtuber_name, updated_at = excluded.updated_at`,
      )
      .bind(channelId, name, nowIso)),
    BATCH_CHUNK_SIZE,
  );
}

/** The cached name of each channel that has one, by channel id. */
export async function listRecapNames(db: D1Database): Promise<Map<string, string>> {
  const { results } = await db.prepare(`SELECT channel_id, twvtuber_name FROM recap_names`).all<{ channel_id: string; twvtuber_name: string }>();
  return new Map(results.map((row) => [row.channel_id, row.twvtuber_name]));
}

/**
 * The channels a Twitch consent withdrawal marked for a recompute (decision 11), in channel id order, each with the
 * marker the withdrawal set. `setTwitchHistoryPermission` writes the marks, in the batch that deletes the Twitch rows.
 */
export async function listDirty(db: D1Database): Promise<{ channelId: string; marker: string }[]> {
  const { results } = await db.prepare(`SELECT channel_id, marker FROM recap_dirty ORDER BY channel_id`).all<{ channel_id: string; marker: string }>();
  return results.map((row) => ({ channelId: row.channel_id, marker: row.marker }));
}

/**
 * Clears a channel's mark, but only while it still holds `marker`, the one read before the recompute. A withdrawal
 * that lands during the recompute sets a new marker, and the channel stays marked for the next drain.
 */
export async function clearDirty(db: D1Database, channelId: string, marker: string): Promise<void> {
  await db.prepare(`DELETE FROM recap_dirty WHERE channel_id = ?1 AND marker = ?2`).bind(channelId, marker).run();
}

interface RecordDbRow {
  video_id: string; platform: string; title: string | null; thumbnail_url: string | null;
  actual_start: string; actual_end: string; category_name: string | null;
}
interface AccountDbRow { login: string; status: string; history_granted_at: string | null }
interface ChangeDbRow { stream_id: string; observed_at: string; category_name: string }
interface MilestoneDbRow { type: "debut" | "anniversary" | "graduate"; date: string }

// The view already leaves out ended Twitch streams unless the broadcaster consented (0004_twitch.sql).
const RECORDS_SQL = `SELECT video_id, platform, title, thumbnail_url, actual_start, actual_end, category_name
  FROM timeline_streams
  WHERE channel_id = ?1 AND status = 'ended' AND availability = 'available'
    AND actual_start IS NOT NULL AND actual_end IS NOT NULL`;
const ACCOUNT_SQL = `SELECT login, status, history_granted_at FROM twitch_accounts WHERE channel_id = ?1`;
// The view's consent condition (0004_twitch.sql:85-86), not only `history_allowed`: the account must be
// verified and have a consent date, or a change row would reach the input with no record to belong to.
const CHANGES_SQL = `SELECT c.stream_id, c.observed_at, c.category_name
  FROM twitch_stream_changes c
  JOIN twitch_streams s ON s.stream_id = c.stream_id
  JOIN twitch_accounts a ON a.user_id = s.user_id
  WHERE a.channel_id = ?1 AND a.status = 'verified' AND a.history_granted_at IS NOT NULL AND s.history_allowed = 1
  ORDER BY c.stream_id, c.observed_at`;
const MILESTONES_SQL = `SELECT type, date FROM milestones WHERE channel_id = ?1`;

/**
 * What the Twitch account says (plan decision 5). The account is known when it is verified or
 * withdrawn (`disabled`), and covered, with its consent date as the Taipei date, only while it
 * is verified and has consented. Without coverage the login is left out, so nothing from the
 * account can reach a document.
 */
function twitchOf(account: AccountDbRow | undefined): ChannelRecapInput["twitch"] {
  if (!account) return { login: null, coveredFrom: null, accountKnown: false };
  const grantedAt = account.status === "verified" ? account.history_granted_at : null;
  const coveredFrom = grantedAt === null ? null : taipeiDate(Date.parse(grantedAt));
  return {
    login: coveredFrom === null ? null : account.login,
    coveredFrom,
    accountKnown: account.status === "verified" || account.status === "disabled",
  };
}

/**
 * Everything the compute core needs about one channel, read in one `db.batch` so that a channel
 * costs one D1 call and the four reads see the same moment. The records are the channel's whole
 * history, ended, available and timed, from the `timeline_streams` view.
 *
 * No Twitch row without consent reaches the input. An ended Twitch stream is in the view, and its
 * category changes are in the input, only while its account is verified and has a consent date and
 * the stream was recorded under that consent (`history_allowed`).
 *
 * `title` is the snapshot's channel name, then the channel row's: the core drops the channel's
 * own name from the series tags with it and prints it as `channel.name`. The display name is the
 * override, then the twvtuber name, then the title (decision 12).
 */
export async function loadChannelRecapInput(
  db: D1Database,
  channel: ChannelRow,
  ctx: { snapshotChannel?: SnapshotChannel; twvtuberName?: string; overrides: RecapOverrides },
): Promise<ChannelRecapInput> {
  const id = channel.channel_id;
  const [records, account, changes, milestones] = (await db.batch([
    db.prepare(RECORDS_SQL).bind(id),
    db.prepare(ACCOUNT_SQL).bind(id),
    db.prepare(CHANGES_SQL).bind(id),
    db.prepare(MILESTONES_SQL).bind(id),
  ])) as [D1Result<RecordDbRow>, D1Result<AccountDbRow>, D1Result<ChangeDbRow>, D1Result<MilestoneDbRow>];

  const categoryChanges = new Map<string, { atMs: number; category: string }[]>();
  for (const row of changes.results) {
    const key = `twitch:${row.stream_id}`;
    const change = { atMs: Date.parse(row.observed_at), category: row.category_name };
    const list = categoryChanges.get(key);
    if (list) list.push(change);
    else categoryChanges.set(key, [change]);
  }

  const title = ctx.snapshotChannel?.name ?? channel.name ?? id;
  return {
    channelId: id,
    title,
    displayName: ctx.overrides.channels.get(id)?.displayName ?? ctx.twvtuberName ?? title,
    avatar: ctx.snapshotChannel?.avatar ?? channel.avatar_url ?? null,
    group: ctx.snapshotChannel?.group ?? null,
    twitch: twitchOf(account.results[0]),
    records: records.results.map((row): RecapRecord => ({
      id: row.video_id,
      platform: row.platform === "twitch" ? "twitch" : "youtube",
      title: row.title ?? "",
      thumbnail: row.thumbnail_url,
      startMs: Date.parse(row.actual_start),
      endMs: Date.parse(row.actual_end),
      category: row.category_name,
    })),
    categoryChanges,
    milestones: milestones.results.map(({ type, date }) => ({ type, date })),
  };
}
