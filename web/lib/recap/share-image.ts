// Turns a share frame into a PNG in the browser (UI §7.5). Client only: the engine reads the
// live DOM, and the subset fonts are installed into the page's own document.

export interface PixelSize { width: number; height: number }

/**
 * The engine is a chunk of its own: snapdom is 117 KB gzipped, over a third of the 330 that the recap page's script came to with it
 * in, and only the share panel draws with it. It is fetched when the panel opens (`warmShareEngine`) or, failing that, when the
 * first image is drawn, and not with the page. The module system keeps the first load, so asking again costs nothing.
 */
const loadEngine = () => import("@zumer/snapdom");

/** Starts fetching the engine, in the time that the fonts take. It never rejects: the draw that needs the engine fails on its own. */
export function warmShareEngine(): Promise<void> {
  return loadEngine().then(
    () => undefined,
    () => undefined,
  );
}

/** A frame is laid out at a third of its image size and exported at 3x, so a 360 px frame gives 1080 px. */
const SCALE = 3;
const FONT_FAMILY = "Recap Noto Sans TC";
const FONT_WEIGHTS = [400, 700, 900] as const;

export const SHARE_FONT_STACK =
  'var(--font-dm-sans), "DM Sans", "Recap Noto Sans TC", "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';

/**
 * How long a draw waits for the page's fonts to settle. `loadShareFonts` has had its eight seconds by then (Ruling R6), and a font
 * file that it let go of at its deadline is still being asked for, which keeps `document.fonts.ready` pending in Chromium for as long
 * as the browser waits for that file. The draw would never start, and the button of the panel would stay disabled. snapdom itself
 * does not wait for that file in Chromium (it came back in 30 ms with one stalled); in WebKit it waits for a face that is still
 * loading, and `loadShareFonts` leaves none in the page at its deadline (the review of Task 15).
 */
const FONTS_READY_TIMEOUT_MS = 1500;

/** Resolves when the page's fonts have settled, or after `FONTS_READY_TIMEOUT_MS`, whichever comes first. */
async function fontsSettled(): Promise<void> {
  const ready = document.fonts?.ready;
  if (!ready) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, FONTS_READY_TIMEOUT_MS);
  });
  try {
    await Promise.race([ready, expired]);
  } finally {
    clearTimeout(timer);
  }
}

/** The longest that a draw waits for an image of the picture to decode (`decodePicture`). */
const PICTURE_DECODE_TIMEOUT_MS = 1000;

/**
 * Decodes an image of the picture that a capture draws, which gives the fonts of that picture their turns of the main thread before
 * anything is drawn: decoding is waiting, and drawing is work that crowds those turns out. WebKit keeps the picture of a data URL
 * once, whoever asks for it, so the drawings that follow find the fonts of this one in place. It answers with the image, which the
 * draw holds on to until it is done, and with nothing when there is nothing to decode. It never rejects, and waits no longer than
 * `PICTURE_DECODE_TIMEOUT_MS`.
 */
async function decodePicture(url: unknown): Promise<HTMLImageElement | undefined> {
  if (typeof url !== "string" || url === "") return undefined;
  const image = new Image();
  if (typeof image.decode !== "function") return undefined;
  image.src = url;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, PICTURE_DECODE_TIMEOUT_MS);
  });
  try {
    await Promise.race([image.decode().catch(() => undefined), expired]);
  } finally {
    clearTimeout(timer);
  }
  return image;
}

/**
 * How many times a capture is drawn at most while two drawings of it are looked for that agree: the one that a late font may have
 * spoiled, the one that is right, the one that shows that it is, and one more in case the font was later still.
 */
const MAX_DRAWINGS = 4;

/** Whether two PNGs are the same bytes. */
async function sameBytes(a: Blob, b: Blob): Promise<boolean> {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  const first = new Uint8Array(await a.arrayBuffer());
  const second = new Uint8Array(await b.arrayBuffer());
  for (let index = 0; index < first.length; index += 1) if (first[index] !== second[index]) return false;
  return true;
}

/**
 * Draws until two drawings in a row are the same PNG, and answers with the second of them; after `MAX_DRAWINGS` drawings that never
 * agree, with the last. A drawing that fails fails the image.
 *
 * On WebKit snapdom draws the frame as an SVG picture, which is a document of its own with its own copy of the fonts (snapdom inlines
 * them), and that copy loads in turns of the main thread that snapdom's own drawing crowds out. The face of a card's CJK subset
 * can come some 100 ms after a drawing that was made without it, and until it does every glyph set in it is invisible: WebKit shows
 * nothing for a face that is still loading. snapdom cannot tell. It answers once its picture has ink and holds still, and the panels
 * and the Latin digits are ink (the race that the final review found, R1). The face is there for the drawing that follows, so a
 * second drawing that differs from the first says that a third is worth making, and two that agree say that nothing arrived between
 * them.
 */
async function drawUntilTwoAgree(draw: () => Promise<Blob>): Promise<Blob> {
  let latest = await draw();
  for (let drawings = 1; drawings < MAX_DRAWINGS; drawings += 1) {
    const next = await draw();
    if (await sameBytes(latest, next)) return next;
    latest = next;
  }
  return latest;
}

/**
 * Renders `node`, laid out at size/3 CSS px, to a PNG of exactly `size`.
 *
 * snapdom inlines the page's web fonts and images itself, so every image the node shows must
 * be readable cross-origin (it has to come with an Access-Control-Allow-Origin header); one
 * that is not comes out blank. On WebKit the fonts of snapdom's own picture may come after a drawing that was made too soon, so an image
 * of the picture is decoded first (`decodePicture`), and the capture is drawn until two drawings agree (`drawUntilTwoAgree`).
 */
export async function renderToPng(node: HTMLElement, size: PixelSize): Promise<Blob> {
  // A face that is still loading would be measured and embedded as its fallback.
  await fontsSettled();
  const { snapdom } = await loadEngine();
  // The frame is laid out at a third of its image, so this is 3 for every size. It is worked out from the width the browser gave
  // the frame, so that the image is `size` wide whatever that came to; a node with no layout is the frame it should have been.
  const scale = node.offsetWidth > 0 ? size.width / node.offsetWidth : SCALE;
  // snapdom multiplies the CSS size by `scale` and then by `dpr`, which defaults to the
  // screen's, so a 3x phone would come out at 9x. Its toBlob() answers with an SVG unless
  // asked for a PNG, and `invalidate` stops a repeat capture being served from its memo.
  const capture = await snapdom(node, { scale, dpr: 1, invalidate: true });
  const picture = await decodePicture(capture.url);
  try {
    return await drawUntilTwoAgree(() => capture.toBlob({ format: "png" }));
  } finally {
    picture?.removeAttribute("src");
  }
}

/** How long one request for a picture may take: the three seconds that snapdom gives its own. */
const PICTURE_TIMEOUT_MS = 3000;
/** How long after a request for a picture fails the second one is made. */
const PICTURE_RETRY_MS = 1000;

/**
 * The picture at `src` as a data: URL, or null when it cannot be had. snapdom inlines each picture of a frame by fetching it, draws a
 * data: URL as it is, and draws a grey box with 「img」 in it for a picture that does not come. yt3.ggpht.com, which has the avatars,
 * answered 8 of about 25 of its requests with 429 in the release check (Task 20), now and then with nothing else going on, while the
 * page's own pictures came. So the share panel fetches the avatar itself: cross-origin, as snapdom must, and with no referrer and no
 * cookies, as the page's pictures are asked for; once more a second after a request that fails or an answer that is not a picture;
 * and null after that, which the frame draws as the channel's initial (ChannelAvatar).
 */
export async function inlinePicture(src: string | null): Promise<string | null> {
  if (src === null) return null;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, PICTURE_RETRY_MS));
    try {
      const response = await fetch(src, {
        mode: "cors",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(PICTURE_TIMEOUT_MS),
      });
      const type = (response.headers.get("content-type") ?? "").split(";")[0]!.trim();
      if (response.ok && type.startsWith("image/")) return dataUrl(type, new Uint8Array(await response.arrayBuffer()));
    } catch {
      // A request that CORS refuses or that runs out of time is asked again, as an answer that is an error is.
    }
  }
  return null;
}

/** `bytes` of the media type `type` as a data: URL. */
function dataUrl(type: string, bytes: Uint8Array): string {
  let binary = "";
  // In pieces: String.fromCharCode takes its characters as arguments, and a picture has more bytes than one call can take.
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return `data:${type};base64,${btoa(binary)}`;
}

/** The Google Fonts CSS for Noto Sans TC 400/700/900, cut down to the distinct characters of `text`. */
export function cjkSubsetCssUrl(text: string): string {
  const url = new URL("https://fonts.googleapis.com/css2");
  url.searchParams.set("family", `Noto Sans TC:wght@${FONT_WEIGHTS.join(";")}`);
  url.searchParams.set("text", [...new Set(text)].join(""));
  url.searchParams.set("display", "block");
  return url.href;
}

/**
 * How long the whole font load may take, the stylesheet and the font files together, counted from its start. The share panel waits
 * for `loadShareFonts` before it draws the image, so a request that stalls, the stylesheet or a font file, would leave its button
 * disabled for good (Ruling R6).
 */
const FONT_TIMEOUT_MS = 8000;

/**
 * Loads Noto Sans TC 400/700/900 for `text` as the family "Recap Noto Sans TC". The new name
 * keeps the subset, which holds only these characters, from shadowing an installed Noto
 * Sans TC elsewhere in the stack. Resolves true only when all three weights have loaded, and
 * false instead of throwing when they have not, or when the load takes longer than eight
 * seconds from the start; the frame then falls back to the system fonts. The stylesheet request
 * is aborted at the deadline. A font request that is still pending then is let go of, not waited
 * for: it finishes in the background, and nothing is put into the page after the deadline. The
 * subset that this load put into the page is taken out again at the deadline, with its faces that
 * are still loading. Left there, snapdom would go on to fetch the file that is not coming, to embed
 * it, and wait for it, and WebKit's font set would stay "loading". Drawn through the panel with
 * the three font files never answered, the image came after 13.0 s in Chromium and 9.9 s in
 * WebKit that way, and after 9.9 s and 8.4 s with the style taken out (the review of Task 15).
 */
export async function loadShareFonts(text: string): Promise<boolean> {
  let expired = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The style this load put into the page, once it has. A later load's is not its to take out. */
  let installed: HTMLStyleElement | undefined;
  const deadline = new Promise<false>((resolve) => {
    timer = setTimeout(() => {
      expired = true;
      installed?.remove();
      resolve(false);
    }, FONT_TIMEOUT_MS);
  });

  async function load(): Promise<boolean> {
    try {
      const response = await fetch(cjkSubsetCssUrl(text), { signal: AbortSignal.timeout(FONT_TIMEOUT_MS) });
      if (!response.ok) return false;
      const css = (await response.text()).replace(/(font-family:\s*)(["']?)Noto Sans TC\2/g, `$1$2${FONT_FAMILY}$2`);
      // The image is being drawn with the fonts it has by now, and the next one's subset may be in the page.
      if (expired) return false;
      document.querySelector("style[data-recap-fonts]")?.remove();
      const style = document.createElement("style");
      style.setAttribute("data-recap-fonts", "");
      style.textContent = css;
      document.head.appendChild(style);
      installed = style;
      // jsdom has no FontFaceSet; there the style is all there is to wait for.
      const fonts = document.fonts;
      if (!fonts) return true;
      const faces = await Promise.all(FONT_WEIGHTS.map((weight) => fonts.load(`${weight} 16px "${FONT_FAMILY}"`, text)));
      return faces.every((loaded) => loaded.length > 0);
    } catch {
      return false;
    }
  }

  try {
    return await Promise.race([load(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
