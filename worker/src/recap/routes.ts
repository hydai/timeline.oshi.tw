import { z } from "zod";
import { RECAP_CHANNEL_ID } from "../r2";
import { boundedText } from "../twitch-api";
import type { Env } from "../types";
import { HIDEABLE_CARDS, renderPublicDocument } from "./document";
import { recomputePeriod, runRecapJob, withRecapLock, type RecapDeps } from "./job";
import { parsePeriodId, RecapInputError } from "./period";
import { publishPeriod, RecapStateError, removeChannelRecaps, syncChannelPublication, unpublishPeriod } from "./publish";
import { getPeriodRow, getPrefs, getResult, listPrefs, listResults, savePrefs, type ChannelPrefs, type PeriodRow } from "./store";
import type { Period } from "./types";

/*
 * The operator's `/recap/*` endpoints (data doc §6.10 and §6.11). `index.ts` has checked the token before it calls
 * `handleRecapRequest`. Every response here is JSON with `Cache-Control: no-store`.
 *
 *   POST /recap/run                                 the daily job
 *   POST /recap/recompute?period=…[&recheck=1]      one period, for every channel; 202 while its recheck is unfinished
 *   POST /recap/publish?period=…                    makes a frozen period public, or an open year counted to the end of a frozen month
 *   POST /recap/unpublish?period=…                  takes a period off R2
 *   GET  /recap/result?period=…[&channel=…]         stored results, with each channel's hidden cards removed
 *   POST /recap/prefs                               a channel's hold, opt-out and hidden cards
 *
 * An id is checked before anything is read or written, so none that would build a bad R2 key gets that far. The
 * status says what went wrong: 400 for input the recap refuses, 404 for a period, channel or result that is not
 * there, 409 for a state conflict or when another writer holds the recap lease, 405 for the wrong method, and for
 * anything else a 500 with the error's message, which is logged. Every writer takes the lease, the same one the
 * daily job holds, so none of them overlaps another.
 */

/** The most a preferences body may hold, in bytes. */
const PREFS_BODY_MAX_BYTES = 8192;

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

/** Another run or request holds the recap lease. Sending the request again later is the remedy. */
const busy = (): Response => json({ error: "busy" }, 409);

/** What the request names is not there: a period with no row, a channel that is not tracked, a channel with no result. */
class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

interface Ctx { request: Request; url: URL; env: Env; deps: RecapDeps }

/** The `period` query parameter. A missing one, or one that is not `YYYY` or `YYYY-MM`, is a `RecapInputError`. */
function periodOf(url: URL): Period {
  return parsePeriodId(url.searchParams.get("period") ?? "");
}

/** The optional `channel` query parameter: `null` when it is absent, and a `RecapInputError` when it is not a channel id. */
function channelOf(url: URL): string | null {
  const channel = url.searchParams.get("channel");
  if (channel !== null && !RECAP_CHANNEL_ID.test(channel)) throw new RecapInputError("channel must be a YouTube channel id: UC and 22 more characters");
  return channel;
}

/** `recheck=1` asks for the recheck. Leaving it out does not, and nothing else is a value. */
function recheckOf(url: URL): boolean {
  const recheck = url.searchParams.get("recheck");
  if (recheck !== null && recheck !== "1") throw new RecapInputError("recheck must be 1 when it is given");
  return recheck !== null;
}

async function requirePeriodRow(env: Env, periodId: string): Promise<PeriodRow> {
  const row = await getPeriodRow(env.DB, periodId);
  if (row === null) throw new NotFoundError(`recap period ${periodId} does not exist`);
  return row;
}

/** Whether the channel has a `channels` row, enabled or not: its preferences row references it, and a missing one is a foreign key error. */
async function channelExists(env: Env, channelId: string): Promise<boolean> {
  return (await env.DB.prepare("SELECT 1 FROM channels WHERE channel_id = ?1").bind(channelId).first()) !== null;
}

/**
 * Runs `fn` under the recap lease, which the daily job takes too, with the time of the request. Answers 409 busy
 * when another holder has it. An error `fn` throws goes on, and the lease is released first.
 */
async function locked({ env, deps }: Ctx, fn: (now: string) => Promise<Response>): Promise<Response> {
  const now = deps.now();
  const response = await withRecapLock(env, now, deps.schedule.lockSeconds, () => fn(now));
  return response === "busy" ? busy() : response;
}

async function run({ env, deps }: Ctx): Promise<Response> {
  const report = await runRecapJob(env, deps);
  return report.busy ? busy() : json(report);
}

/** 200 with the report when the period was recomputed, 202 when the recheck has not covered it yet and nothing was computed. */
async function recompute({ env, deps, url }: Ctx): Promise<Response> {
  const period = periodOf(url);
  const recheck = recheckOf(url);
  const report = await recomputePeriod(env, deps, period.id, { recheck });
  if (report === "busy") return busy();
  return json(report, report.done ? 200 : 202);
}

/**
 * The period row is looked up here, before the lease: `publishPeriod` throws the same `RecapStateError` for a period
 * with no row as for one it may not publish, and the two have different statuses. A row is never deleted, so the
 * lookup stays true when the lease is taken. Whether the period may be published is `publishPeriod`'s own check,
 * under the lease.
 */
async function publish(ctx: Ctx): Promise<Response> {
  const { env, url } = ctx;
  const period = periodOf(url);
  await requirePeriodRow(env, period.id);
  return locked(ctx, async (now) => json(await publishPeriod(env, period.id, now)));
}

/** A period that was never published has nothing to remove and answers `{ removed: 0 }`. */
async function unpublish(ctx: Ctx): Promise<Response> {
  const { env, url } = ctx;
  const period = periodOf(url);
  await requirePeriodRow(env, period.id);
  return locked(ctx, async (now) => json(await unpublishPeriod(env, period.id, now)));
}

/** The period row as the operator reads it: everything but the rules, which `index.json` carries for a published period. */
function withoutRules({ rules: _rules, ...row }: PeriodRow): Omit<PeriodRow, "rules"> {
  return row;
}

/**
 * Reads need no lease. A document comes out as its public copy would: the channel's hidden cards are removed, whether
 * or not the period is published and whether or not the channel is held. With `channel`, that is the document itself;
 * without, every result of the period, in channel id order, next to the period row.
 */
async function result({ env, url }: Ctx): Promise<Response> {
  const period = periodOf(url);
  const channelId = channelOf(url);
  const row = await requirePeriodRow(env, period.id);

  if (channelId !== null) {
    const stored = await getResult(env.DB, period.id, channelId);
    if (stored === null) throw new NotFoundError(`recap period ${period.id} has no result for ${channelId}`);
    return json(renderPublicDocument(stored.document, (await getPrefs(env.DB, channelId)).hiddenCards));
  }

  const prefs = await listPrefs(env.DB);
  const results = (await listResults(env.DB, period.id)).map(({ channelId: id, document, anomalies }) => {
    const channelPrefs = prefs.get(id);
    const hiddenCards = channelPrefs?.hiddenCards ?? [];
    return { channelId: id, hold: channelPrefs?.hold ?? false, hiddenCards, anomalies, document: renderPublicDocument(document, hiddenCards) };
  });
  return json({ period: withoutRules(row), results });
}

/**
 * Unknown keys are errors, so that a typo, or the store's `optedOut` for the request's `optOut`, cannot pass as no
 * change. At least one of the three settings is needed: `hiddenCards: []` is one, and shows every card again.
 */
const prefsBody = z.strictObject({
  channelId: z.string().regex(RECAP_CHANNEL_ID),
  hold: z.boolean().optional(),
  optOut: z.boolean().optional(),
  hiddenCards: z.array(z.enum(HIDEABLE_CARDS)).optional(),
}).refine(
  ({ hold, optOut, hiddenCards }) => hold !== undefined || optOut !== undefined || hiddenCards !== undefined,
  { message: "Give at least one of hold, optOut and hiddenCards" },
);

async function readPrefsBody(request: Request): Promise<z.infer<typeof prefsBody>> {
  let raw: unknown;
  try {
    raw = JSON.parse(await boundedText(request, PREFS_BODY_MAX_BYTES));
  } catch (error) {
    throw new RecapInputError(`The body must be JSON of at most 8 KB: ${messageOf(error)}`);
  }
  const parsed = prefsBody.safeParse(raw);
  if (!parsed.success) throw new RecapInputError(z.prettifyError(parsed.error));
  return parsed.data;
}

/**
 * Sets a channel's preferences. The fields the body leaves out keep their stored values (a channel with no row has
 * the defaults), and the merged preferences are saved and answered, in the store's names: the request says `optOut`,
 * and the preferences `optedOut`. Then R2 follows: an opted-out channel is removed (results and objects, every
 * period) and any other channel is brought in line with its preferences in every published period.
 *
 * The preferences are saved first, and R2 is rewritten from them whether or not they changed, so a request that fails
 * on R2 is repaired by sending it again. The channel is looked up before the lease, and nothing is written for one
 * that is not tracked.
 */
async function setPrefs(ctx: Ctx): Promise<Response> {
  const { env } = ctx;
  const body = await readPrefsBody(ctx.request);
  if (!(await channelExists(env, body.channelId))) throw new NotFoundError(`channel ${body.channelId} is not tracked`);
  return locked(ctx, async (now) => {
    const stored = await getPrefs(env.DB, body.channelId);
    const prefs: ChannelPrefs = {
      channelId: body.channelId,
      hold: body.hold ?? stored.hold,
      optedOut: body.optOut ?? stored.optedOut,
      hiddenCards: body.hiddenCards ?? stored.hiddenCards,
    };
    await savePrefs(env.DB, prefs, now);
    if (prefs.optedOut) await removeChannelRecaps(env, prefs.channelId, now);
    else await syncChannelPublication(env, prefs.channelId, now);
    return json({ ok: true, prefs });
  });
}

const ROUTES = new Map<string, { method: "GET" | "POST"; handle: (ctx: Ctx) => Promise<Response> }>([
  ["/recap/run", { method: "POST", handle: run }],
  ["/recap/recompute", { method: "POST", handle: recompute }],
  ["/recap/publish", { method: "POST", handle: publish }],
  ["/recap/unpublish", { method: "POST", handle: unpublish }],
  ["/recap/result", { method: "GET", handle: result }],
  ["/recap/prefs", { method: "POST", handle: setPrefs }],
]);

/**
 * Answers a request for a path under `/recap/`: 404 for a path that is not a route, 405 with `Allow` for the wrong
 * method. The token has been checked by the caller. A `RecapInputError` is a 400, a `NotFoundError` a 404 and a
 * `RecapStateError` a 409. Any other error is a 500 whose body is its message, and is logged with the path and
 * nothing of the request's headers.
 */
export async function handleRecapRequest(request: Request, env: Env, deps: RecapDeps): Promise<Response> {
  const url = new URL(request.url);
  const route = ROUTES.get(url.pathname);
  if (route === undefined) return json({ error: "not found" }, 404);
  if (request.method !== route.method) return json({ error: "method not allowed" }, 405, { Allow: route.method });
  try {
    return await route.handle({ request, url, env, deps });
  } catch (error) {
    if (error instanceof RecapInputError) return json({ error: error.message }, 400);
    if (error instanceof NotFoundError) return json({ error: error.message }, 404);
    if (error instanceof RecapStateError) return json({ error: error.message }, 409);
    console.error(JSON.stringify({ message: "recap request failed", path: url.pathname, error: messageOf(error) }));
    return json({ error: messageOf(error) }, 500);
  }
}
