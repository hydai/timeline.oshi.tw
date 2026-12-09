// The link previews of the recap pages (UI §8, data §6.9): what the images are called, which recaps they are drawn from and the
// fonts they are drawn in. Server only, like build-data.ts, whose snapshot the images are made from: it uses node:crypto, and the
// functions that reach the network take the `fetch` to use, so that a test can pass a fake.
import { createHash } from "node:crypto";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { channelProfiles } from "../channel-aliases";
import type { RecapBuildData } from "./build-data";
import { findPeriod, listsChannel } from "./data";
import type { RecapContext } from "./views/context";
import { summaryView } from "./views/labels";

/** The image of a year that carries nobody's numbers: what a page gets until its recap is published (UI §8). */
export const GENERIC_OG_FILE = "generic.png";

/**
 * What a link to a recap says while there are no numbers to say, and what the generic image asks. It is promotional copy (UI §12): it
 * speaks to the reader, as 「你推」, and asks a question.
 */
export const GENERIC_PREVIEW_LINE = "你推這一年播了多久？點進來看看";

/** Where a year's image is served: `/recap/og/2026/<file>`. */
export function ogImagePath(year: number, file: string): string {
  return `/recap/og/${year}/${file}`;
}

/** The recaps the build has said it cannot draw, so that asking for one again (every image and every page does) says so once. */
const warnedOf = new Set<string>();

/**
 * The context a channel's recap in a period is drawn from, or null when there is no recap to draw. That is what the page itself would
 * call 找不到: the index lacks the period or does not list the channel in it (a VTuber who has since asked to be left out is no longer
 * listed, whatever the snapshot still holds), or the document was not downloaded or cannot be read. A channel with no slug has no page
 * to preview. The slug is the channel's main one, whatever alias a page is reached by.
 *
 * A document that is read, but lacks a block that the summary needs, is no recap to draw either: its summary is what the image and the
 * description show, and a view that throws would stop the whole build. The log says which one, by its channel and its period and
 * nothing that the document holds, and the page gets the generic preview.
 */
export function buildContext(data: RecapBuildData, periodId: string, channelId: string): RecapContext | null {
  const profile = channelProfiles[channelId];
  const period = findPeriod(data.index, periodId);
  if (!profile || !period || !listsChannel(period, channelId)) return null;
  const doc = data.document(periodId, channelId);
  if (!doc) return null;
  const ctx: RecapContext = { doc, period, index: data.index, slug: profile.slug };
  try {
    summaryView(ctx);
  } catch {
    const key = `${periodId}/${channelId}`;
    if (!warnedOf.has(key)) {
      warnedOf.add(key);
      console.warn(`recap: the document of channel ${channelId} in ${periodId} cannot be drawn as a summary, so its page gets the generic link preview`);
    }
    return null;
  }
  return ctx;
}

/**
 * The version of the way the images are drawn (OgImages.tsx and the fonts): the name of an image hashes it along with what the image
 * shows. The summary view says what the numbers and the words are, and says nothing of the layout, so an image drawn another way after
 * some were published would have kept its name, and a platform that keeps a preview a long time would have kept showing the old one
 * (the review of the whole branch). Raise it with any change to how the images look, once images are published: every name then moves.
 */
export const OG_LAYOUT_VERSION = 1;

/**
 * The name of a channel's image: the channel and a hash of what the image shows, which is the summary view, and of the version of the
 * layouts, so that a new number or a new layout makes a new name (data §6.9). Platforms keep a preview for a long time, and a name that
 * stays the same while the image changes would show the old one. What does not show, such as when the document was generated, is not in
 * the view, and the name stays.
 */
export function ogFileFor(ctx: RecapContext, layoutVersion: number = OG_LAYOUT_VERSION): string {
  const hash = createHash("sha256").update(`${layoutVersion}:${JSON.stringify(summaryView(ctx))}`).digest("hex").slice(0, 10);
  return `${ctx.doc.channel.id}-${hash}.png`;
}

/** The images a year has besides the generic one: one for every channel its period lists that has a recap to draw, in the order of the index. */
export function personalOgFiles(data: RecapBuildData, year: number): { file: string; ctx: RecapContext }[] {
  const period = findPeriod(data.index, String(year));
  if (!period) return [];
  return period.channels.flatMap(({ id }) => {
    const ctx = buildContext(data, period.id, id);
    return ctx ? [{ file: ogFileFor(ctx), ctx }] : [];
  });
}

/**
 * `personalOgFiles` for the build, which stops when a year's index lists two or more channels and none of them gets an image of its own
 * (the final review, Ruling R49). One recap that cannot be drawn is warned of, and the other channels keep their previews. All of them
 * at once is no odd document but a regression in what draws the summary, and a green build would ship the generic image for every
 * channel of the year without anybody noticing. A year the index does not list, or lists with one channel or none, does not stop it:
 * one channel that cannot be drawn is the odd document the warning is for, and a year with no channel has nothing to draw.
 */
export function requirePersonalOgFiles(data: RecapBuildData, year: number): { file: string; ctx: RecapContext }[] {
  const files = personalOgFiles(data, year);
  const listed = findPeriod(data.index, String(year))?.channels.length ?? 0;
  if (listed >= 2 && files.length === 0) {
    throw new Error(
      `recap ${year}: the index lists ${listed} channels and none of them has a preview image of its own: `
      + "each fell back to the generic image (the log above says why), and the build stops instead of shipping nothing but generic previews",
    );
  }
  return files;
}

const FONT_WEIGHTS = [400, 700, 900] as const;
export interface OgFont { name: string; data: ArrayBuffer; weight: (typeof FONT_WEIGHTS)[number]; style: "normal" }

/**
 * DM Sans comes whole and draws the Latin letters and digits (UI §7.5, §11.4). The Noto families are cut down by `text=` to the characters
 * it lacks, which is everything but ASCII, so that their files hold nothing else. A Latin letter or a space in a Noto file would be drawn
 * in it, and in the wrong place: satori measures every character in the first font of the stack that has it, which is DM Sans for ASCII,
 * but draws a word in the font of its first character. In 「実Hitomi的 2026」 the Latin letters and the space after 「的」 would be drawn in
 * Noto, at Noto's widths, while the next word is placed at DM Sans's, and the space shrinks, grows or goes.
 */
const FONT_FAMILIES = [
  { name: "DM Sans", subset: false },
  { name: "Noto Sans TC", subset: true },
  { name: "Noto Sans JP", subset: true },
] as const;

/** Whether a single character is one that DM Sans draws and a Noto file must not hold: the printable ASCII, from the space to the tilde. */
const isAscii = (character: string): boolean => character >= " " && character <= "~";

/**
 * What the Noto families are asked for when an image has nothing beyond ASCII, which none of ours has: the API answers an empty `text=`
 * with the whole font, some 7 MB a weight. No image draws U+3000, the ideographic space.
 */
const UNDRAWN_CHARACTER = String.fromCodePoint(0x3000);

async function okResponse(url: string, fetchImpl: typeof fetch): Promise<Response> {
  const response = await fetchImpl(url);
  if (!response.ok) throw new Error(`Google Fonts answered ${response.status} for ${url}`);
  return response;
}

/** The file of each weight in a stylesheet: every `@font-face` has a weight and a `src: url(...)`. */
function fontFiles(css: string): Map<number, string> {
  const files = new Map<number, string>();
  for (const [, face = ""] of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const weight = /font-weight:\s*(\d+)/.exec(face)?.[1];
    const url = /src:\s*url\(["']?([^)"']+)["']?\)/.exec(face)?.[1];
    if (weight && url && !files.has(Number(weight))) files.set(Number(weight), url);
  }
  return files;
}

async function loadFamily(family: string, characters: string | null, fetchImpl: typeof fetch): Promise<OgFont[]> {
  const subset = characters === null ? "" : `&text=${encodeURIComponent(characters)}`;
  const css = await (await okResponse(`https://fonts.googleapis.com/css2?family=${family.replace(/ /g, "+")}:wght@${FONT_WEIGHTS.join(";")}${subset}`, fetchImpl)).text();
  const files = fontFiles(css);
  return Promise.all(FONT_WEIGHTS.map(async (weight): Promise<OgFont> => {
    const url = files.get(weight);
    if (!url) throw new Error(`Google Fonts sent no ${weight} file for ${family}`);
    return { name: family, data: await (await okResponse(url, fetchImpl)).arrayBuffer(), weight, style: "normal" };
  }));
}

/**
 * The fonts of an image (UI §7.5): DM Sans for Latin letters and digits, then the Chinese and Japanese Noto Sans, each in 400, 700 and
 * 900, as TrueType files from Google Fonts. `text` is every character the image shows: DM Sans comes whole, and the two Noto families
 * are cut down to its distinct characters that are not ASCII. The API answers a client it does not know, such as Node's `fetch`, with
 * TrueType, which `next/og` can read; it answers a browser with WOFF2, which it cannot. Any request that is not OK rejects: an image
 * drawn without its fonts would show empty boxes for every Chinese character, and that must stop the build, not ship.
 */
export async function ogFonts(text: string, fetchImpl: typeof fetch = fetch): Promise<OgFont[]> {
  const characters = [...new Set(text)].filter((character) => !isAscii(character)).join("") || UNDRAWN_CHARACTER;
  const families = await Promise.all(FONT_FAMILIES.map(({ name, subset }) => loadFamily(name, subset ? characters : null, fetchImpl)));
  return families.flat();
}

/**
 * Every string and number below `node`, in order: what an image shows, so that it can be asked for the fonts it needs. A function
 * component is called, as `next/og` calls it when it draws one; the layouts are pure, and have no hooks.
 */
export function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (!isValidElement(node)) return "";
  const { type, props } = node as ReactElement<{ children?: ReactNode }>;
  return textOf(typeof type === "function" ? (type as (props: unknown) => ReactNode)(props) : props.children);
}

/** How long a build waits for an avatar before it draws the initial instead. */
const AVATAR_TIMEOUT_MS = 10_000;

/** The type of a picture `next/og` can draw, from its first bytes: PNG, JPEG or GIF. WebP, AVIF and the rest it cannot, and say nothing about. */
function drawableType(bytes: Buffer): string | null {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (bytes.subarray(0, 4).toString("latin1") === "GIF8") return "image/gif";
  return null;
}

/** Says in the log that an avatar is left out of its image, and why, and answers null: the image shows the initial of the name instead. */
function avatarLeftOut(url: string, why: string): null {
  console.warn(`recap: the avatar ${url} is left out of its link preview, which shows the initial of the name instead: ${why}`);
  return null;
}

/**
 * The avatar as a data URL, which is how the layout is given a picture, so that drawing it needs no request of its own. Null when
 * there is no avatar, the host does not give it in time or at all, or what it gives is not a picture `next/og` can draw: the image
 * shows the initial of the name instead, the way the avatar of the pages does, and the build goes on. Every one of these but having no
 * avatar is said in the log, with the avatar's address and the reason: a build whose host refused every avatar would otherwise draw
 * the initial for every channel and say nothing.
 */
export async function avatarDataUrl(url: string | null, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  if (!url) return null;
  try {
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(AVATAR_TIMEOUT_MS) });
    if (!response.ok) return avatarLeftOut(url, `the host answered ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    const type = drawableType(bytes);
    return type === null ? avatarLeftOut(url, "it is not a PNG, JPEG or GIF, the pictures that can be drawn") : `data:${type};base64,${bytes.toString("base64")}`;
  } catch (error) {
    return avatarLeftOut(url, `it could not be had (${error instanceof Error ? error.message : String(error)})`);
  }
}
