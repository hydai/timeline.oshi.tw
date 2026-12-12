// Computes every channel's palette (推し色) before `next build` (redesign §5.4, §5.5): from the channel's avatar, or from the main colour
// an override picked, or else the palette the last build left in .recap-data/, or else the default. scripts/recap-build-data.mjs runs it
// right after the snapshot, and scripts/recap-palettes.mjs runs it alone, for the pre-release check, which also gets the sheet of every
// channel's colours. lib/recap/build-data.ts reads the palettes.json this writes.
//
// The sampling and the palettes are lib/recap/palette.ts, which is erasable TypeScript so that Node can import it as it is. sharp only
// decodes an avatar here: it is a devDependency, and nothing a client bundle reaches imports this file.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import {
  DEFAULT_PALETTE, PALETTE_ROLES, SAMPLE_SIZE, checkPalette, hexOf, isPalette, paletteFromOverride, paletteFromSample, sampleAvatar,
} from "../../lib/recap/palette.ts";

/**
 * @typedef {import("../../lib/recap/palette.ts").Palette} Palette
 * Where a palette came from, and what its avatar's sample said (null unless it came from an avatar, or from an earlier build's avatar):
 * `main` is the main colour as a hex, the way the spike writes its seed, or null when the sample had none or there was no sample.
 * @typedef {{ source: "avatar" | "override" | "previous" | "default", status: "auto" | "weak" | "lowChroma" | null, main: string | null, palette: Palette }} PaletteEntry
 * @typedef {{ id: string, name: string, avatar: string | null }} PaletteChannel
 * The part of `fetch` that is used for an avatar, so that a test can pass a fake.
 * @typedef {(url: string, init: { signal: AbortSignal }) => Promise<{ ok: boolean, status: number, arrayBuffer(): Promise<ArrayBuffer> }>} AvatarFetch
 */

/** The file the palettes are written to, and read back from, in the recap directory: { "version": 1, "palettes": { "<channel id>": PaletteEntry } }. */
export const PALETTES_FILE = "palettes.json";
/** The sheet of every channel's colours, for the check before a release. */
export const SHEET_FILE = "palettes.html";

/** An avatar is sampled at 80 px, so the 240 px one is enough, and it is smaller than the 800 px one the registry holds. */
const FETCH_WIDTH = 240;
/** How long an avatar may take to arrive. */
const FETCH_TIMEOUT_MS = 10_000;
/** The waits between the three tries: before the second one, and before the third. */
const RETRY_WAITS_MS = [1000, 3000];
/**
 * How many channels in a row may fail because the avatar host does before it is not asked for the rest. A channel that fails costs three tries of up
 * to 10 s and the waits between them, a channel after the next: a host that answers nothing would hold a build of 46 channels for about 26 minutes,
 * and one that answers 429 for about 3.5. The host fails when a request gets no answer (it throws, or our own timeout cuts it off), when it answers
 * 429 or a 5xx, and when a body breaks off as it is read. An avatar that is gone (a 403, a 404, a 410) and a body that is not a picture are the
 * channel's own: the host answered, so the channel ends the run as one that reads does, and a build whose avatars are mostly gone asks for every one.
 */
const GIVE_UP_AFTER = 5;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The address of the same avatar at 240 px: `…=s800-c-k-c0x00ffffff-no-rj` becomes `…=s240-c-k-c0x00ffffff-no-rj`. An address with no
 * `=s<digits>` is not one that says its size, and stays as it is.
 * @param {string} url
 * @returns {string}
 */
export function avatarAt240(url) {
  return url.replace(/=s\d+/, `=s${FETCH_WIDTH}`);
}

/**
 * The pixels of an avatar for `sampleAvatar`: cut square from the middle to 80 × 80, with no alpha channel, as the spike did it, and as
 * sRGB with three channels whatever the picture was. A greyscale picture has one channel in its file and a CMYK one four, and the sampler
 * refuses any length but 80 × 80 × 3: sharp 0.35.4 happens to give three for both after `removeAlpha`, and this says so instead of relying
 * on it, so that a greyscale avatar comes out as a palette (§5.3), never as an error.
 * @param {Uint8Array} bytes The avatar, as it is in a file: JPEG, PNG, WebP and so on. Anything else throws.
 * @returns {Promise<Uint8Array>} 80 × 80 × 3 bytes.
 */
export async function decodeAvatar(bytes) {
  const { data, info } = await sharp(bytes)
    .resize(SAMPLE_SIZE, SAMPLE_SIZE, { fit: "cover" })
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.width !== SAMPLE_SIZE || info.height !== SAMPLE_SIZE || info.channels !== 3) {
    throw new Error(`expected ${SAMPLE_SIZE} × ${SAMPLE_SIZE} pixels of 3 channels, got ${info.width} × ${info.height} of ${info.channels}`);
  }
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const STATUSES = ["auto", "weak", "lowChroma"];
const SOURCES = ["avatar", "override", "previous", "default"];
const HEX_COLOUR = /^#[0-9A-F]{6}$/;

/**
 * The palettes the last build wrote to `dir`, by channel id: {} when there is no such file. A file that is not version 1, or that
 * holds an entry whose palette is not a palette, throws: it is not something to guess at, and the build stops, as it does for the index.
 * @param {string} dir
 * @returns {Promise<Record<string, PaletteEntry>>}
 */
export async function readPalettesFile(dir) {
  const file = join(dir, PALETTES_FILE);
  let text;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") return {};
    throw error;
  }
  const refused = (what) => new Error(`recap palettes: ${file} ${what}; delete it and the palettes are computed again`);
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw refused("is not JSON");
  }
  if (!isObject(raw) || raw.version !== 1 || !isObject(raw.palettes)) throw refused("is not a version 1 palettes file");
  return Object.fromEntries(Object.entries(raw.palettes).map(([id, entry]) => {
    if (!isObject(entry) || !isPalette(entry.palette)) throw refused(`holds a palette for ${id} that is not a palette`);
    return [id, {
      source: SOURCES.includes(entry.source) ? entry.source : "avatar",
      status: STATUSES.includes(entry.status) ? entry.status : null,
      main: typeof entry.main === "string" && HEX_COLOUR.test(entry.main) ? entry.main : null,
      palette: entry.palette,
    }];
  }));
}

/** `id (name)`, how a message names a channel. */
const labelOf = ({ id, name }) => `${id} (${name})`;

/** Why a try failed, in a few words for the log: the status, the timeout, or what went wrong, with its error code when it has one. Never the address. */
function reasonOf(error) {
  if (!(error instanceof Error)) return String(error);
  const code = error.cause?.code;
  return typeof code === "string" ? `${error.message}, ${code}` : error.message;
}

/**
 * One try: the avatar's pixels, or null with why there are none (`reason`, for the log) and whether the avatar host is to blame (`hostFailed`). The host
 * is to blame when the request throws (no answer, a network error, our own timeout), when it answers 429 or a 5xx, and when the body breaks off as it is
 * read. Any other answer that is not OK, such as a 403, a 404 or a 410, and a body that is not a picture are the avatar's own: the host answered.
 * @returns {Promise<{ pixels: Uint8Array | null, reason: string, hostFailed: boolean }>}
 */
async function fetchPixels(url, { fetchImpl, decode }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`no answer in ${FETCH_TIMEOUT_MS / 1000} s`)), FETCH_TIMEOUT_MS);
  // Whatever fails before the host has answered, or while its body is read, is the host's.
  let hostFailed = true;
  try {
    const response = await fetchImpl(url, { signal: controller.signal });
    if (!response.ok) {
      hostFailed = response.status === 429 || response.status >= 500;
      throw new Error(`answered ${response.status}`);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    // The host sent all of it, so a body that is not a picture is the avatar's.
    hostFailed = false;
    return { pixels: await decode(bytes), reason: "", hostFailed };
  } catch (error) {
    return { pixels: null, reason: reasonOf(error), hostFailed };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Up to three tries, a wait before the second and the third. The pixels, or null with the reason the last try failed and whether the host failed on it:
 * the last try is the one that says how the avatar host stands, and the one whose reason the log gives.
 * @returns {Promise<{ pixels: Uint8Array | null, reason: string, hostFailed: boolean }>}
 */
async function pixelsOf(avatar, { fetchImpl, decode, wait }) {
  const url = avatarAt240(avatar);
  let read = { pixels: null, reason: "", hostFailed: false };
  for (let attempt = 0; attempt <= RETRY_WAITS_MS.length; attempt += 1) {
    if (attempt > 0) await wait(RETRY_WAITS_MS[attempt - 1]);
    read = await fetchPixels(url, { fetchImpl, decode });
    if (read.pixels !== null) break;
  }
  return read;
}

/**
 * How the run stands with the avatar host: `failedInARow` is the channels, one after the next, whose last try failed because the host did (see
 * GIVE_UP_AFTER), and `notAsked` is how many were then left without a try. A channel that reads its avatar, or whose avatar the host answers for with
 * a 404 or a body that is not a picture, ends the run. A channel with an override or with no avatar asks the host for nothing: it neither adds to the
 * run nor ends it.
 * @typedef {{ failedInARow: number, notAsked: number }} HostRun
 */

/**
 * An avatar's pixels, or null and the reason (pixelsOf), as long as the host is worth asking. The last try of a channel says how the run goes on: if the
 * host failed on it (`hostFailed`) the channel adds to the run, and if the host answered, with a picture or with a 404 or a body that is not one, it ends
 * the run. After GIVE_UP_AFTER in a row the host is not asked again, whatever the avatar of the channel is.
 * @param {string} avatar
 * @param {HostRun} host
 */
async function readAvatar(avatar, { fetchImpl, decode, wait, host }) {
  if (host.failedInARow >= GIVE_UP_AFTER) {
    host.notAsked += 1;
    return { pixels: null, reason: "the avatar host kept failing, so it was not asked" };
  }
  const read = await pixelsOf(avatar, { fetchImpl, decode, wait });
  host.failedInARow = read.hostFailed ? host.failedInARow + 1 : 0;
  return read;
}

/** The entry of an override. Whoever wrote the file by hand is told which channel, and what is wrong with its colour. */
function overrideEntry(channel, override) {
  const main = typeof override?.main === "string" ? override.main.toUpperCase() : override?.main;
  try {
    return { source: "override", status: null, main, palette: paletteFromOverride(main) };
  } catch (error) {
    throw new Error(`recap palettes: the override of ${labelOf(channel)} has no main colour I can use: ${error.message}`, { cause: error });
  }
}

/** The entry of a sample of an avatar. */
function avatarEntry(pixels) {
  const sample = sampleAvatar(pixels);
  return { source: "avatar", status: sample.status, main: sample.main === null ? null : hexOf(sample.main), palette: paletteFromSample(sample) };
}

/**
 * One channel's entry, by the chain of §5.5: an override; else its avatar, tried three times; else what the last build had; else the default.
 * A channel that is not as it should be is logged, with the reason.
 */
async function entryOf(channel, { overrides, previous, fetchImpl, decode, wait, log, host }) {
  if (Object.hasOwn(overrides, channel.id)) return overrideEntry(channel, overrides[channel.id]);

  let why = "it has no avatar";
  if (typeof channel.avatar === "string" && channel.avatar !== "") {
    const { pixels, reason } = await readAvatar(channel.avatar, { fetchImpl, decode, wait, host });
    if (pixels !== null) {
      const entry = avatarEntry(pixels);
      if (entry.status !== "auto") log(`recap palettes: ${entry.status} ${labelOf(channel)}: main ${entry.main ?? "none"}, look at its colours on the sheet`);
      return entry;
    }
    why = `its avatar could not be read (${reason})`;
  }

  // A default is not a palette to keep: while the avatar cannot be read, the log lists the channel with the default every time.
  const before = Object.hasOwn(previous, channel.id) ? previous[channel.id] : undefined;
  if (before !== undefined && before.source !== "default") {
    log(`recap palettes: previous ${labelOf(channel)}: ${why}, so it keeps the palette of the last build`);
    return { source: "previous", status: before.status, main: before.main, palette: before.palette };
  }
  log(`recap palettes: default ${labelOf(channel)}: ${why}, and there is no earlier palette to keep, so it gets the default pink`);
  return { source: "default", status: null, main: null, palette: DEFAULT_PALETTE };
}

/** The line that ends the log: how many channels came out each way. An avatar's palette counts by its status, the others by their source. */
function totalsLine(count, entries) {
  const counts = { auto: 0, weak: 0, lowChroma: 0, override: 0, previous: 0, default: 0 };
  for (const entry of Object.values(entries)) counts[entry.source === "avatar" ? entry.status : entry.source] += 1;
  const { auto, weak, lowChroma, override, previous, default: fallback } = counts;
  return `recap palettes: ${count} channels: ${auto} auto, ${weak} weak, ${lowChroma} lowChroma, ${override} override, ${previous} previous, ${fallback} default`;
}

/**
 * The palette of each channel, one channel after the next: no concurrency, to stay clear of 429s. Every channel gets a palette:
 *
 *  1. An override in `overrides` gives its main colour, and no fetch is made.
 *  2. Else its avatar, at 240 px, is fetched (10 s at most) and sampled. A request that fails, an answer that is not OK, a timeout or a body
 *     that is not a picture is tried again after 1 s, and once more after 3 s. After five channels in a row whose avatar could not be read because
 *     the host failed (no answer or a timeout, a 429 or a 5xx, a body that broke off) the avatar host is not asked again: the channels left go on to
 *     3 and 4, and one line of the log says how many were not asked. An avatar that is gone (a 403, a 404, a 410) or a body that is not a picture
 *     does not count, since the host answered: the channel ends the run.
 *  3. Else the palette in `previous`, with its status and main colour.
 *  4. Else the default palette, and the log names the channel.
 *
 * Every palette is checked with `check` once all of them are made. One that fails stops the build, with the name of each channel that does,
 * where its palette came from (its `source`) and the checks it fails: a colour that cannot be read does not ship, and the message says whether
 * to look at an avatar, an override, the last build or the default. The log ends with the totals.
 *
 * @param {{
 *   channels: PaletteChannel[],
 *   overrides?: Record<string, { main: string, note?: string }>,
 *   previous?: Record<string, PaletteEntry>,
 *   fetchImpl?: AvatarFetch,
 *   decode?: (bytes: Uint8Array) => Promise<Uint8Array>,
 *   wait?: (ms: number) => Promise<void>,
 *   log?: (message: string) => void,
 *   check?: (palette: Palette) => string[],
 * }} options `decode` turns what the avatar host sent into 80 × 80 × 3 bytes of pixels; `wait` is what the waits between tries are made with.
 * @returns {Promise<Record<string, PaletteEntry>>} By channel id, in the order of `channels`.
 */
export async function buildPalettes({
  channels, overrides = {}, previous = {}, fetchImpl = fetch, decode = decodeAvatar, wait = sleep, log = console.log, check = checkPalette,
}) {
  /** @type {[string, PaletteEntry][]} */
  const pairs = [];
  /** @type {HostRun} */
  const host = { failedInARow: 0, notAsked: 0 };
  for (const channel of channels) {
    pairs.push([channel.id, await entryOf(channel, { overrides, previous, fetchImpl, decode, wait, log, host })]);
  }
  const entries = Object.fromEntries(pairs);
  if (host.notAsked > 0) {
    log(`recap palettes: ${GIVE_UP_AFTER} channels in a row could not read their avatar, so the avatar host was not asked for the ${host.notAsked} channel${host.notAsked === 1 ? "" : "s"} after them: each keeps the palette of the last build, or gets the default pink`);
  }

  const failures = [];
  for (const channel of channels) {
    const { palette, source } = entries[channel.id];
    const faults = check(palette);
    if (faults.length > 0) failures.push(`${labelOf(channel)}, source ${source}: ${faults.join(", ")}`);
  }
  if (failures.length > 0) {
    throw new Error(`recap palettes: ${failures.length} palette${failures.length === 1 ? "" : "s"} fail${failures.length === 1 ? "s" : ""} the contrast checks, and the build stops instead of shipping text that cannot be read:\n  ${failures.join("\n  ")}`);
  }

  log(totalsLine(channels.length, entries));
  return entries;
}

const escapeHtml = (text) => String(text)
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");

const SHEET_STYLE = `
  body { font: 14px/1.4 system-ui, sans-serif; margin: 24px; color: #222; }
  table { border-collapse: collapse; }
  th, td { padding: 8px 12px; border-bottom: 1px solid #ddd; text-align: left; vertical-align: top; }
  tr[data-source="previous"], tr[data-source="default"], tr[data-status="weak"], tr[data-status="lowChroma"] { background: #fff6dd; }
  small { color: #666; }
  img { display: block; border-radius: 50%; }
  .swatches { display: flex; flex-wrap: wrap; gap: 6px; list-style: none; margin: 0; padding: 0; width: 510px; } /* six of 80 px: eleven roles are 6 + 5 */
  .swatches li { width: 80px; font-size: 11px; }
  .chip { display: block; height: 28px; border: 1px solid #0003; border-radius: 4px; }
  .sample { width: 220px; }
  .panel { padding: 8px 12px; border-radius: 8px; margin-bottom: 6px; }
  .pill { display: inline-block; padding: 4px 14px; border-radius: 999px; }
`;

/** One row of the sheet: the channel, where its palette came from, a swatch for each role, and a card's worth of how they sit together. */
function sheetRow(channel, entry) {
  const { palette } = entry;
  const swatches = PALETTE_ROLES.map((role) =>
    `<li><span class="chip" style="background:${escapeHtml(palette[role])}"></span>${role}<br>${escapeHtml(palette[role])}</li>`).join("");
  const avatar = typeof channel.avatar === "string" && channel.avatar !== ""
    ? `<img src="${escapeHtml(avatarAt240(channel.avatar))}" width="96" height="96" alt="">`
    : "<small>no avatar</small>";
  const status = entry.status === null ? "" : `, ${escapeHtml(entry.status)}`;
  const main = entry.main === null ? "" : `, main ${escapeHtml(entry.main)}`;
  return `<tr data-source="${escapeHtml(entry.source)}" data-status="${escapeHtml(entry.status ?? "")}">
<td>${avatar}</td>
<td>${escapeHtml(channel.name)}<br><small>${escapeHtml(channel.id)}</small></td>
<td>${escapeHtml(entry.source)}${status}<br><small>${escapeHtml(palette.route)}${main}</small></td>
<td><ul class="swatches">${swatches}</ul></td>
<td class="sample">
<div class="panel" style="background:${escapeHtml(palette.light)};color:${escapeHtml(palette.ink)}">light, ink</div>
<div class="panel" style="background:${escapeHtml(palette.soft)};color:${escapeHtml(palette.ink)}">soft, ink</div>
<span class="pill" style="background:${escapeHtml(palette.base)};color:${escapeHtml(palette.onBase)}">base, onBase</span>
</td>
</tr>`;
}

/** The sheet: one row for each channel that has a palette, in the order of `channels`. Plain HTML, to open from the file. */
function sheetHtml(entries, channels) {
  const rows = channels.filter(({ id }) => Object.hasOwn(entries, id)).map((channel) => sheetRow(channel, entries[channel.id]));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Recap palettes</title>
<style>${SHEET_STYLE}</style>
</head>
<body>
<h1>Recap palettes</h1>
<p>${rows.length} channels, written by <code>npm --prefix web run recap:palettes</code> and by the build. Rows on yellow are the ones to look at:
a colour that is weak or lowChroma, or one kept from the last build or the default. For a colour that does not look like the person, put a main
colour in <code>web/lib/recap/palette-overrides.json</code>.</p>
<table>
<thead>
<tr><th>Avatar</th><th>Channel</th><th>Palette from</th><th>Colours</th><th>On a card</th></tr>
</thead>
<tbody>
${rows.join("\n")}
</tbody>
</table>
</body>
</html>
`;
}

/**
 * Writes palettes.json, and the sheet of the colours next to it, into `dir`, which is made when it is not there. Nothing else in `dir` is touched.
 * @param {string} dir
 * @param {Record<string, PaletteEntry>} entries
 * @param {PaletteChannel[]} channels The channels the sheet has a row for, with the names and avatars it shows.
 */
export async function writePalettes(dir, entries, channels) {
  await writePalettesFile(dir, entries);
  await writeFile(join(dir, SHEET_FILE), sheetHtml(entries, channels));
}

/**
 * Writes palettes.json alone into `dir`, which is made when it is not there: what `writePalettes` writes first, and what the build puts back
 * when it fails after the snapshot emptied `dir` (runBuildData).
 * @param {string} dir
 * @param {Record<string, PaletteEntry>} entries
 */
export async function writePalettesFile(dir, entries) {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, PALETTES_FILE), `${JSON.stringify({ version: 1, palettes: entries }, null, 2)}\n`);
}

/** The channels of the registry, as the palettes need them. */
async function registryChannels() {
  const registry = JSON.parse(await readFile(new URL("../../data/channel-aliases.json", import.meta.url), "utf8"));
  return Object.entries(registry).map(([id, profile]) => ({ id, name: profile.name, avatar: profile.avatar ?? null }));
}

/** The file of the main colours the owner picks (§5.4). */
const OVERRIDES_URL = new URL("../../lib/recap/palette-overrides.json", import.meta.url);

/**
 * The main colours the owner picked (§5.4), by channel id: `{}` while there is none. It is the one input a person edits by hand, so a file
 * that is not JSON, or not an object, stops the build with its path; an id that is no channel's is for runPalettes to warn about.
 * @param {string} [file] web/lib/recap/palette-overrides.json, unless a test gives another.
 * @returns {Promise<Record<string, { main: string, note?: string }>>}
 */
export async function readOverrides(file = fileURLToPath(OVERRIDES_URL)) {
  const text = await readFile(file, "utf8");
  let overrides;
  try {
    overrides = JSON.parse(text);
  } catch (error) {
    throw new Error(`recap palettes: ${file} is not JSON: ${error.message}`, { cause: error });
  }
  if (!isObject(overrides)) throw new Error(`recap palettes: ${file} must be an object of channel ids`);
  return overrides;
}

/**
 * Builds the palettes of `channels` and writes them to `dir`. A palette that fails its check stops the run before anything is written.
 * @param {{
 *   dir: string,
 *   previous?: Record<string, PaletteEntry>,
 *   channels?: PaletteChannel[],
 *   overrides?: Record<string, { main: string, note?: string }>,
 *   fetchImpl?: AvatarFetch,
 *   decode?: (bytes: Uint8Array) => Promise<Uint8Array>,
 *   wait?: (ms: number) => Promise<void>,
 *   log?: (message: string) => void,
 *   check?: (palette: Palette) => string[],
 * }} options `channels` is every channel of web/data/channel-aliases.json unless it is given, and `overrides` is web/lib/recap/palette-overrides.json.
 * An override for an id that is none of the channels' is used by nothing, and its ids are logged first, in one line of their own, as a
 * warning: an id copied wrong would otherwise leave its channel with the avatar's colours without a word.
 * @returns {Promise<Record<string, PaletteEntry>>}
 */
export async function runPalettes({ dir, previous = {}, channels, overrides, fetchImpl, decode, wait, log = console.log, check }) {
  const listed = channels ?? await registryChannels();
  const picked = overrides ?? await readOverrides();
  const ids = new Set(listed.map(({ id }) => id));
  const unknown = Object.keys(picked).filter((id) => !ids.has(id));
  if (unknown.length > 0) {
    log(`recap palettes: WARNING: no channel of the registry has these ids of palette-overrides.json, so their colours are not used: ${unknown.join(", ")}`);
  }
  const entries = await buildPalettes({ channels: listed, overrides: picked, previous, fetchImpl, decode, wait, log, check });
  await writePalettes(dir, entries, listed);
  return entries;
}
