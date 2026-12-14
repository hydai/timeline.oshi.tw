// What scripts/recap-preview.mjs is made of: period ids, the index of a preview, the mirror of the data host that
// `next dev` reads, and the server that serves it (data §6.11: the operator checks every recap in the real page
// before publishing it).
//
// Nothing here writes anywhere but the mirror, a directory that `mkdtemp` makes under the operating system's
// temporary directory, so that unpublished data never lands in the repository. The trigger token goes out in one
// header of one request kind, to the Worker, and is in no message, log line or file.
//
// This file cannot import TypeScript. The little it shares with the Worker (the period ids, the order of the index,
// the dates a period is listed with) is written out here, next to a note on where it comes from, and
// test/recap/preview-tool.test.ts holds it to the same values.
import { rmSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** The snapshot to mirror when none is named: the default of SNAPSHOT_URL in lib/snapshot.ts. */
export const DEFAULT_SNAPSHOT_URL = "https://data.oshi.tw/streams/v1/snapshot.json";

/** The port the mirror is served on unless --port says another. */
export const DEFAULT_PORT = 8788;

/** Where `next dev` runs by default, which is where the printed recap URLs point. */
const DEV_ORIGIN = "http://localhost:3000";

/** Where the mirror keeps the snapshot, the archive and the recap directory, as the data host does. NEXT_PUBLIC_SNAPSHOT_URL names the snapshot in it, and the page finds the others next to it. */
const MIRROR_DIR = "streams/v1";

/** A YouTube channel id, as the Worker takes one (RECAP_CHANNEL_ID in worker/src/r2.ts). It is also what keeps a file name inside the mirror. */
const CHANNEL_ID = /^UC[\w-]{22}$/;

/**
 * A failure the operator can act on. Its message says what happened and what to do, and the script prints that
 * and nothing else.
 */
export class PreviewError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = "PreviewError";
  }
}

/**
 * The part of `fetch` that is used, so that a test can pass a fake.
 * @typedef {(url: string, init?: RequestInit) => Promise<Response>} Fetch
 */

/** @typedef {{ id: string, displayName: string }} ListedChannel */
/**
 * A period as the preview shows it: the channels it lists, how many results are held back, and the dates its documents
 * were counted for. A period with no document has no dates, and is listed with the dates its id names.
 * @typedef {{ id: string, channels: ListedChannel[], held: number, from?: string, to?: string }} ShownPeriod
 */

const YEAR_ID = /^\d{4}$/;
const MONTH_ID = /^\d{4}-(?:0[1-9]|1[0-2])$/;

/** The days of a month, the way parsePeriodId in worker/src/recap/period.ts counts them. */
function daysInMonth(year, month) {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

/**
 * The dates a period id stands for, as an index lists them: `2026` is a year, `2026-02` a month, and anything else,
 * a padded or suffixed id included, throws. It is parsePeriodId of the Worker (worker/src/recap/period.ts), and
 * what keeps an id fit to be a directory name.
 * @param {string} periodId
 * @returns {import("../../lib/recap/types").Period}
 */
export function periodBounds(periodId) {
  if (YEAR_ID.test(periodId)) return { id: periodId, kind: "year", from: `${periodId}-01-01`, to: `${periodId}-12-31` };
  if (MONTH_ID.test(periodId)) {
    const last = String(daysInMonth(Number(periodId.slice(0, 4)), Number(periodId.slice(5)))).padStart(2, "0");
    return { id: periodId, kind: "month", from: `${periodId}-01`, to: `${periodId}-${last}` };
  }
  throw new PreviewError(`period id must be YYYY or YYYY-MM, not ${JSON.stringify(periodId)}`);
}

const byChannelId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The order publish.ts writes the index in: latest end first, and on the same last day a year before the month that ends with it. */
function latestFirst(a, b) {
  if (a.to !== b.to) return a.to < b.to ? 1 : -1;
  return Number(a.kind === "month") - Number(b.kind === "month");
}

/**
 * The index of what a preview shows, written the way `writeRecapIndex` in worker/src/recap/publish.ts writes the
 * published one: the periods latest first, and in each the channels by channel id. A period is listed with the dates
 * it is given, which are those its documents were counted for (an early year ends at its cutoff there, where its id
 * says 12/31), and with the dates its id names when it is given none. Every period counts as published at `nowIso`.
 * @param {{ periods: { id: string, channels: ListedChannel[], from?: string, to?: string }[], rules: import("../../lib/recap/types").RecapRulesSnapshot, nowIso: string }} options
 * @returns {import("../../lib/recap/types").RecapIndex}
 */
export function previewIndex({ periods, rules, nowIso }) {
  const listed = periods.map(({ id, channels, from, to }) => {
    const named = periodBounds(id);
    return {
      ...named,
      from: from ?? named.from,
      to: to ?? named.to,
      publishedAt: nowIso,
      rules,
      channels: channels.map((channel) => ({ id: channel.id, displayName: channel.displayName })).sort(byChannelId),
    };
  });
  return { version: "1.0.0", generated_at: nowIso, periods: listed.sort(latestFirst) };
}

/** Throws unless `ids` names at least one period, each of them a period id. */
function assertPeriods(ids) {
  if (ids.length === 0) throw new PreviewError("--periods needs at least one period id, such as 2026 or 2026-11");
  for (const id of ids) periodBounds(id);
}

/**
 * The ids in `--periods`: comma separated, each once, in the order given, with blanks skipped.
 * @param {string} text
 * @returns {string[]}
 */
export function parsePeriodList(text) {
  const ids = [...new Set(text.split(",").map((id) => id.trim()).filter((id) => id !== ""))];
  assertPeriods(ids);
  return ids;
}

/**
 * The file the token is read from: the one TIMELINE_TRIGGER_TOKEN_FILE names, or else `.timeline-trigger-token` in the
 * repository root, which is `../../` from web/scripts/recap-preview.mjs.
 * @param {Record<string, string | undefined>} env
 * @param {string | URL} scriptUrl The `import.meta.url` of scripts/recap-preview.mjs.
 */
export function tokenFilePath(env, scriptUrl) {
  const named = env.TIMELINE_TRIGGER_TOKEN_FILE;
  if (named !== undefined && named !== "") return named;
  return fileURLToPath(new URL("../../.timeline-trigger-token", scriptUrl));
}

/**
 * The token in `file`, without the whitespace around it. A message names the file and never shows what is in it.
 * @param {string} file
 */
export async function readToken(file) {
  let text;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    throw new PreviewError(
      error?.code === "ENOENT"
        ? `the token file ${file} does not exist: put the Worker's trigger token in it, or name another file in TIMELINE_TRIGGER_TOKEN_FILE`
        : `cannot read the token file ${file} (${error?.code ?? "unknown error"})`,
    );
  }
  const token = text.trim();
  if (token === "") throw new PreviewError(`the token file ${file} is empty`);
  // It travels in a header, so it has to be fit for one: plain printable ASCII on one line. Anything else is more than a token.
  if (!/^[\x20-\x7e]+$/.test(token)) throw new PreviewError(`the token file ${file} must hold the token alone: one line of plain ASCII`);
  return token;
}

/**
 * `text` with every place the token appears taken out, for what the Worker says and for what an error says.
 * @param {string} text
 * @param {string} token
 */
export function redactToken(text, token) {
  return token === "" ? text : text.split(token).join("[token]");
}

/**
 * The absolute path `relativePath` names under `root`, or null when that is not under it: a path that climbs out,
 * one that is absolute, one with a NUL in it. The root itself is not under it. What the mirror writes and what its
 * server reads go through here.
 * @param {string} root
 * @param {string} relativePath
 * @returns {string | null}
 */
export function resolveInside(root, relativePath) {
  if (relativePath.includes("\0")) return null;
  const base = resolve(root);
  const file = resolve(base, relativePath);
  return file.startsWith(base + sep) ? file : null;
}

/** `1 recap`, `2 recaps`. */
const countRecaps = (count) => `${count} recap${count === 1 ? "" : "s"}`;

/**
 * The page of a recap on the development server, which is lib/recap/views/context.ts `recapPath` after the origin: a month
 * is `?month=` on its year's page, written without a leading zero.
 */
function recapUrl(origin, slug, periodId) {
  const month = periodId.slice(5);
  return `${origin}/recap/${periodId.slice(0, 4)}/${encodeURIComponent(slug)}${month === "" ? "" : `?month=${Number(month)}`}`;
}

/**
 * What the script prints once the mirror is served: where it is, the command that computes the palettes and starts the
 * site against it, where the sheet of the palettes is, and one URL per recap, with nothing else on the line, so that a
 * script can read the list. A channel with no slug has no page, and is named by its id.
 * @param {{ dir: string, port: number, periods: { id: string, channels: ListedChannel[] }[], aliases: Record<string, { slug: string }>, devOrigin?: string }} options
 * @returns {string[]}
 */
export function previewLines({ dir, port, periods, aliases, devOrigin = DEV_ORIGIN }) {
  const lines = [
    `recap preview: unpublished recaps are mirrored in ${dir} and served on http://127.0.0.1:${port}`,
    "recap preview: press Ctrl-C to stop it, which deletes the mirror",
    "",
    "Start the site against it with:",
    // The pages take each channel's colours from web/.recap-data/palettes.json, which `next dev` does not make: a channel with none gets the default pink.
    `npm --prefix web run recap:palettes && NEXT_PUBLIC_SNAPSHOT_URL=http://127.0.0.1:${port}/streams/v1/snapshot.json npm --prefix web run dev`,
    "Every channel's colours: web/.recap-data/palettes.html (written by recap:palettes)",
  ];
  for (const { id, channels } of periods) {
    lines.push("", channels.length === 0 ? `${id}: no recaps to show` : `${id}: ${countRecaps(channels.length)}`);
    for (const channel of channels) {
      const profile = Object.hasOwn(aliases, channel.id) ? aliases[channel.id] : undefined;
      lines.push(
        profile === undefined
          ? `no page: ${channel.id} (${channel.displayName}) has no slug in web/data/channel-aliases.json`
          : recapUrl(devOrigin, profile.slug, id),
      );
    }
  }
  lines.push(
    "",
    "The page keeps what it fetched in localStorage, a recap for up to an hour: after another run, clear the site data of localhost:3000 or start with another --port.",
  );
  return lines;
}

/** Hosts where the token may travel over plain http: this machine. Anywhere else it goes over https or not at all. */
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * The Worker's address as a URL, when the token may be sent to it: over https, or over plain http on this machine. The
 * address is never in a message, since it holds the account's subdomain.
 * @param {string} workerUrl
 * @returns {URL}
 */
export function checkWorkerUrl(workerUrl) {
  let url;
  try {
    url = new URL(workerUrl);
  } catch {
    throw new PreviewError("TIMELINE_WORKER_URL is not a URL");
  }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname))) {
    throw new PreviewError("TIMELINE_WORKER_URL must be an https:// URL, so that the token is not sent in the clear");
  }
  return url;
}

/** Why a request got no answer, as a code such as ENOTFOUND. The error itself names the host that was asked, which is not for a message. */
function networkCode(error) {
  const code = error?.cause?.code ?? error?.code;
  return typeof code === "string" ? code : "no answer";
}

/** The `archive/index.json` next to the snapshot, the way archiveIndexUrl in lib/snapshot.ts finds it. */
function archiveIndexUrl(snapshotUrl) {
  const clean = snapshotUrl.split(/[?#]/, 1)[0] ?? snapshotUrl;
  return `${clean.slice(0, clean.lastIndexOf("/") + 1)}archive/index.json`;
}

/** The bytes of a public file. These requests carry no token. */
async function download(url, { fetchImpl, signal }) {
  let response;
  try {
    response = await fetchImpl(url, { signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new PreviewError(`could not download ${url} (${networkCode(error)})`);
  }
  if (!response.ok) throw new PreviewError(`could not download ${url} (${response.status})`);
  return Buffer.from(await response.arrayBuffer());
}

/** What the Worker says about a failure, if it says it in a short text or in JSON: a page of HTML is not for a message. */
async function workerSays(response, token) {
  let text;
  try {
    text = (await response.text()).slice(0, 2000);
  } catch {
    return "";
  }
  let said = "";
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed?.error === "string") said = parsed.error;
  } catch {
    if (text.length <= 100 && !/[<>]/.test(text)) said = text;
  }
  // The token comes out before the text is cut, so that a token on the cut leaves no piece of itself in the message.
  return redactToken(said, token).replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 200);
}

async function workerFailure(response, periodId, token) {
  const { status } = response;
  if (status === 401 || status === 403) return new PreviewError(`the Worker refused the token (${status}): is the token file current?`);
  if (status >= 300 && status < 400) {
    return new PreviewError(`period ${periodId}: the Worker answered ${status}, a redirect, which is not followed so that the token goes nowhere but to the Worker`);
  }
  const said = await workerSays(response, token);
  return new PreviewError(`period ${periodId}: the Worker answered ${status}${said === "" ? "" : ` (${said})`}`);
}

const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The results of `GET /recap/result?period=…`, checked as far as the preview reads them: the channel id (which is
 * also a file name), the hold, and the name the index lists the channel under. The document goes on as it is.
 */
function parseResults(body, periodId) {
  const refuse = (what) => new PreviewError(`period ${periodId}: ${what}`);
  if (!isRecord(body) || !Array.isArray(body.results)) throw refuse("the Worker's answer has no list of results");
  return body.results.map((result, position) => {
    const at = `result ${position + 1} in the Worker's answer`;
    if (!isRecord(result)) throw refuse(`${at} is not an object`);
    if (typeof result.channelId !== "string" || !CHANNEL_ID.test(result.channelId)) throw refuse(`${at} has no channel id that is a YouTube channel id`);
    if (typeof result.hold !== "boolean") throw refuse(`${at} has no hold`);
    const { document } = result;
    if (!isRecord(document) || !isRecord(document.channel) || typeof document.channel.displayName !== "string") {
      throw refuse(`${at} has no document that names its channel`);
    }
    return { channelId: result.channelId, hold: result.hold, displayName: document.channel.displayName, document };
  });
}

/**
 * The dates a period was counted for: those of the `period` block of its first result's document, held or not, the way
 * `storedPeriod` in worker/src/recap/publish.ts takes them for the published index, so that an early year ends at its
 * cutoff and not where its id says. A period with no result, or whose document gives no dates, has none, and the index
 * lists it with the dates its id names.
 */
function countedDates(results) {
  const { from, to } = results[0]?.document.period ?? {};
  return typeof from === "string" && typeof to === "string" ? { from, to } : {};
}

/** One period's results from the Worker. The token is sent here and nowhere else, and a redirect is not followed, so that it cannot be sent on. */
async function fetchPeriodResults({ worker, token, periodId, fetchImpl, signal }) {
  const url = new URL("/recap/result", worker);
  url.searchParams.set("period", periodId);
  let response;
  try {
    response = await fetchImpl(url.href, { headers: { "X-Trigger-Token": token }, redirect: "manual", signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new PreviewError(`could not reach the Worker (${networkCode(error)})`);
  }
  if (!response.ok) throw await workerFailure(response, periodId, token);
  let body;
  try {
    body = await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new PreviewError(`period ${periodId}: the Worker's answer is not JSON`);
  }
  return parseResults(body, periodId);
}

/** Writes `content` to `relativePath` under the mirror, and refuses a path that is not under it. */
async function writeMirrorFile(dir, relativePath, content) {
  const file = resolveInside(dir, relativePath);
  if (file === null) throw new PreviewError(`refusing to write ${JSON.stringify(relativePath)}, which is outside the mirror`);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
}

/** The file of the mirror that a request's URL names, or null. Only a path that is under the root can name one. */
async function readMirrorFile(root, requestUrl) {
  const path = (requestUrl ?? "").split(/[?#]/, 1)[0] ?? "";
  let decoded;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return null;
  }
  if (!decoded.startsWith("/")) return null;
  const file = resolveInside(root, `.${decoded}`);
  if (file === null) return null;
  try {
    return await readFile(file);
  } catch {
    return null; // not there, or a directory
  }
}

/**
 * Whether a page of this origin may read the mirror: a page of this machine, the dev server that the operator checks the
 * recaps in, by any of the names of this machine, on any port. The origin is written the way a browser writes it, with the scheme in
 * lower case and no path, so nothing else is let in: not another site, not a host that only starts or ends like these (`localhost.example.com`),
 * not an origin with no port, and not `null`, which a file or a sandboxed frame sends.
 */
function isLocalOrigin(origin) {
  return typeof origin === "string" && /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):[1-9][0-9]{0,4}$/.test(origin) && Number(origin.slice(origin.lastIndexOf(":") + 1)) <= 65535;
}

/**
 * The headers every answer of the mirror has: no caching, `Vary: Origin` because what the answer lets in depends on it, and, for a page
 * of this machine, `Access-Control-Allow-Origin` with the origin of that page. No other origin gets an access-control header at all.
 */
function mirrorHeaders(request) {
  const origin = request.headers.origin;
  return { "Cache-Control": "no-store", Vary: "Origin", ...(isLocalOrigin(origin) ? { "Access-Control-Allow-Origin": origin } : {}) };
}

/**
 * The mirror as a static site: GET and HEAD for the files under `root`, which the pages of this machine may read (`mirrorHeaders`) on
 * every answer (a 404 as well, so that the page can tell a recap that is missing from one that is blocked), and no caching.
 * Everything in the mirror is JSON. The recaps in it are not published, so no page of another site may read them.
 */
function createMirrorServer(root) {
  return createServer(async (request, response) => {
    const headers = mirrorHeaders(request);
    try {
      if (request.method === "OPTIONS") {
        response.writeHead(204, {
          ...headers,
          // What a preflight asks for is granted to the pages that were let in, and to nobody else.
          ...(headers["Access-Control-Allow-Origin"] === undefined
            ? {}
            : {
                "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
                "Access-Control-Allow-Headers": request.headers["access-control-request-headers"] ?? "*",
                "Access-Control-Max-Age": "600",
              }),
        });
        response.end();
        return;
      }
      if (request.method !== "GET" && request.method !== "HEAD") {
        response.writeHead(405, { ...headers, Allow: "GET, HEAD, OPTIONS", "Content-Type": "text/plain; charset=utf-8" });
        response.end("method not allowed");
        return;
      }
      const body = await readMirrorFile(root, request.url);
      if (body === null) {
        response.writeHead(404, { ...headers, "Content-Type": "text/plain; charset=utf-8" });
        response.end(request.method === "HEAD" ? undefined : "not found");
        return;
      }
      response.writeHead(200, { ...headers, "Content-Type": "application/json; charset=utf-8", "Content-Length": body.length });
      response.end(request.method === "HEAD" ? undefined : body);
    } catch {
      response.writeHead(500, { ...headers, "Content-Type": "text/plain; charset=utf-8" });
      response.end("error");
    }
  });
}

/** Listens on this machine only. Another port, or none at all (0), is for the operator to choose. */
function listen(server, port) {
  return new Promise((done, fail) => {
    server.once("error", (error) => {
      fail(
        new PreviewError(
          error.code === "EADDRINUSE"
            ? `port ${port} is already in use: pick another with --port`
            : `cannot listen on 127.0.0.1:${port} (${error.code ?? "unknown error"})`,
        ),
      );
    });
    server.listen({ port, host: "127.0.0.1" }, () => done());
  });
}

/**
 * Builds the mirror and serves it:
 *
 * 1. a mirror directory under `tmpRoot`, which nothing but this function and `close` removes;
 * 2. the public `snapshot.json` and `archive/index.json`, next to the snapshot URL, under `streams/v1/`;
 * 3. for each period, `GET <worker>/recap/result?period=<id>`: the results that are not held, each one's document
 *    (the public form, hidden cards already removed) as `streams/v1/recap/<id>/channels/<channelId>.json`;
 * 4. `streams/v1/recap/index.json`, from `previewIndex`, each period with the dates its first document gives, held or
 *    not, as the published index has them;
 * 5. a server for all of it on 127.0.0.1, whose address `NEXT_PUBLIC_SNAPSHOT_URL` can then name.
 *
 * Any failure, or an abort of `signal`, removes the mirror and throws; `close` does the same for a preview that is
 * running. The token is sent to the Worker and to nobody else.
 *
 * @param {{
 *   workerUrl: string, token: string, periods: string[], port: number,
 *   rules: import("../../lib/recap/types").RecapRulesSnapshot,
 *   snapshotUrl?: string, fetchImpl?: Fetch, now?: () => Date, tmpRoot?: string, log?: (message: string) => void, signal?: AbortSignal,
 * }} options
 * @returns {Promise<{ dir: string, host: string, port: number, periods: ShownPeriod[], close: () => Promise<void> }>}
 */
export async function startPreview({
  workerUrl, token, periods, port, rules, snapshotUrl = DEFAULT_SNAPSHOT_URL, fetchImpl = fetch, now = () => new Date(),
  tmpRoot = tmpdir(), log = console.log, signal,
}) {
  const worker = checkWorkerUrl(workerUrl);
  assertPeriods(periods);
  signal?.throwIfAborted();

  const dir = await mkdtemp(join(tmpRoot, "recap-preview-"));
  // Whatever ends the process before `close` has run (an error nobody caught, a closed pipe on stdout), the mirror
  // goes with it: unpublished data is not left in a temporary directory.
  const removeOnExit = () => rmSync(dir, { recursive: true, force: true });
  process.once("exit", removeOnExit);
  /** @type {import("node:http").Server | null} */
  let server = null;
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    if (server !== null) {
      const listening = server;
      await new Promise((done) => {
        listening.close(() => done(undefined));
        listening.closeAllConnections();
      });
    }
    await rm(dir, { recursive: true, force: true });
    process.off("exit", removeOnExit);
  };

  try {
    await writeMirrorFile(dir, `${MIRROR_DIR}/snapshot.json`, await download(snapshotUrl, { fetchImpl, signal }));
    await writeMirrorFile(dir, `${MIRROR_DIR}/archive/index.json`, await download(archiveIndexUrl(snapshotUrl), { fetchImpl, signal }));

    /** @type {ShownPeriod[]} */
    const shown = [];
    for (const periodId of periods) {
      signal?.throwIfAborted();
      const results = await fetchPeriodResults({ worker, token, periodId, fetchImpl, signal });
      signal?.throwIfAborted();
      const kept = results.filter((result) => !result.hold);
      for (const { channelId, document } of kept) {
        await writeMirrorFile(dir, `${MIRROR_DIR}/recap/${periodId}/channels/${channelId}.json`, JSON.stringify(document));
      }
      const held = results.length - kept.length;
      log(`recap preview: ${periodId}: ${countRecaps(kept.length)}${held > 0 ? `, ${held} held back` : ""}`);
      shown.push({
        id: periodId,
        channels: kept.map(({ channelId, displayName }) => ({ id: channelId, displayName })).sort(byChannelId),
        held,
        ...countedDates(results),
      });
    }
    if (shown.every(({ channels }) => channels.length === 0)) {
      throw new PreviewError(`nothing to preview: no recap is left in ${periods.join(", ")} once the held ones are out`);
    }

    const index = previewIndex({ periods: shown, rules, nowIso: now().toISOString() });
    await writeMirrorFile(dir, `${MIRROR_DIR}/recap/index.json`, JSON.stringify(index));

    signal?.throwIfAborted();
    server = createMirrorServer(resolve(dir));
    await listen(server, port);
    server.on("error", (error) => log(`recap preview: server error (${error.code ?? "unknown error"})`));
    signal?.throwIfAborted();
    const address = /** @type {import("node:net").AddressInfo} */ (server.address());
    return { dir, host: address.address, port: address.port, periods: shown, close };
  } catch (error) {
    await close().catch(() => undefined);
    throw error;
  }
}
