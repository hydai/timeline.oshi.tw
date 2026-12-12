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

/**
 * A font that a share image is set in. Its subset, which `loadShareFonts` fetches from Google Fonts for the characters of one frame,
 * is installed into the page under a name of its own: the subset holds only these characters, and under the family's own name it
 * would shadow an installed font of that family elsewhere in the stack.
 */
interface ShareFont {
  /** The family at Google Fonts. */
  family: string;
  /** The name that the subset goes by in the page. */
  name: string;
  weights: readonly number[];
  /** The characters of a frame's text that the family is asked for, and none, the empty string, when it is not to be asked for at all. */
  charactersOf(text: string): string;
}

/**
 * The text: Chinese, kana and Latin letters, all in the one weight that Huninn has. It is asked for every character of the frame but
 * the control characters, U+0000 to U+001F and U+007F, that no font draws. The spaces stay in, U+0020, U+00A0 and U+3000, and so does
 * U+2060: a subset without the space leaves it to another font than the page draws it in, and the image then comes out with wider
 * lines, at other heights, than the page (measured in the font pilot of the 2026-12-10 recap redesign).
 */
const HUNINN: ShareFont = {
  family: "Huninn",
  name: "Recap Huninn",
  weights: [400],
  charactersOf: (text) => text.replace(/[\x00-\x1f\x7f]/gu, ""),
};

/**
 * The numbers, 900 for a big one and 800 for the label of a small one. It is asked for the characters of the text from U+0020 to
 * U+007E, the digits among them and the space for the reason that Huninn has it, and for the ones that a label uses from the rest of
 * the Latin subset of the Nunito that the page has: U+00A0 to U+00FF and U+2000 to U+206F, which hold the no-break space, 「·」, 「×」,
 * the dashes, 「…」 and U+2060. The page draws those in Nunito, so the image has to, or Huninn draws them, smaller and higher. It is
 * asked for only when the text has a character from U+0021 to U+007E: a space or the middle dot 「·」 alone is no number, and nothing
 * of the frame would be set in a subset of them.
 */
const NUNITO: ShareFont = {
  family: "Nunito",
  name: "Recap Nunito",
  weights: [800, 900],
  charactersOf: (text) => {
    const characters = text.replace(/[^\x20-\x7e\xa0-\xff\u{2000}-\u{206f}]/gu, "");
    return /[\x21-\x7e]/u.test(characters) ? characters : "";
  },
};

const SHARE_FONTS: readonly ShareFont[] = [HUNINN, NUNITO];

/** The text of a share frame: the Huninn subset, then the fonts of the system, for what Huninn lacks and for when it does not load. */
export const SHARE_TEXT_FONT = '"Recap Huninn", "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';

/** The numbers of a share frame: the Nunito subset, then the text fonts, for the characters that the subset lacks, such as the Chinese of a label. */
export const SHARE_NUMBER_FONT = '"Recap Nunito", ' + SHARE_TEXT_FONT;

/** The Google Fonts CSS for `family` in `weights`, cut down to the distinct characters of `text`. */
export function fontSubsetCssUrl(family: string, weights: readonly number[], text: string): string {
  const url = new URL("https://fonts.googleapis.com/css2");
  url.searchParams.set("family", `${family}:wght@${weights.join(";")}`);
  url.searchParams.set("text", [...new Set(text)].join(""));
  url.searchParams.set("display", "block");
  return url.href;
}

/**
 * How long the whole font load may take, the stylesheets and the font files together, counted from its start. The share panel waits
 * for `loadShareFonts` before it draws the image, so a request that stalls, a stylesheet or a font file, would leave its button
 * disabled for good (Ruling R6).
 */
const FONT_TIMEOUT_MS = 8000;

/**
 * Loads the fonts of a share image for `text`: Huninn 400 for its characters, the control characters apart, and Nunito 800 and 900 for
 * the ones in its ranges (U+0020 to U+007E, U+00A0 to U+00FF, U+2000 to U+206F) when the text has one from U+0021 to U+007E, as the
 * families "Recap Huninn" and "Recap Nunito". A family with no character to ask for is not asked for, since an empty `text` is no
 * subset: Google Fonts answers it with every face of the family.
 * Resolves true only when every weight asked for has loaded, and false instead of throwing when one has not, or when the load takes
 * longer than eight seconds from the start; the frame then falls back to the fonts after the subsets in its stacks. The stylesheet
 * requests are aborted at the deadline. A font request that is still pending then is let go of, not waited for: it finishes in the
 * background, and nothing is put into the page after the deadline. The subsets that this load put into the page are taken out again
 * at the deadline, with their faces that are still loading. Left there, snapdom would go on to fetch the file that is not coming, to
 * embed it, and wait for it, and WebKit's font set would stay "loading". Drawn through the panel with the three font files of Noto
 * Sans TC, which the frames were set in then, never answered, the image came after 13.0 s in Chromium and 9.9 s in WebKit that way,
 * and after 9.9 s and 8.4 s with the style taken out (the review of Task 15).
 */
export async function loadShareFonts(text: string): Promise<boolean> {
  let expired = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The styles this load put into the page, as far as it has. A later load's are not its to take out. */
  const installed: HTMLStyleElement[] = [];
  const signal = AbortSignal.timeout(FONT_TIMEOUT_MS);
  const deadline = new Promise<false>((resolve) => {
    timer = setTimeout(() => {
      expired = true;
      for (const style of installed) style.remove();
      resolve(false);
    }, FONT_TIMEOUT_MS);
  });

  /** Puts the subset of one family into the page, one style for the family and the newest, and waits for each of its weights. */
  async function load(font: ShareFont, characters: string): Promise<boolean> {
    try {
      const response = await fetch(fontSubsetCssUrl(font.family, font.weights, characters), { signal });
      if (!response.ok) return false;
      const css = (await response.text()).replace(new RegExp(`(font-family:\\s*)(["']?)${font.family}\\2`, "g"), `$1$2${font.name}$2`);
      // The image is being drawn with the fonts it has by now, and the next one's subset may be in the page.
      if (expired) return false;
      document.querySelector(`style[data-recap-fonts="${font.name}"]`)?.remove();
      const style = document.createElement("style");
      style.setAttribute("data-recap-fonts", font.name);
      style.textContent = css;
      document.head.appendChild(style);
      installed.push(style);
      // jsdom has no FontFaceSet; there the style is all there is to wait for.
      const fonts = document.fonts;
      if (!fonts) return true;
      const faces = await Promise.all(font.weights.map((weight) => fonts.load(`${weight} 16px "${font.name}"`, characters)));
      return faces.every((loaded) => loaded.length > 0);
    } catch {
      return false;
    }
  }

  try {
    const wanted = SHARE_FONTS.map((font) => ({ font, characters: font.charactersOf(text) })).filter(({ characters }) => characters !== "");
    const loading = Promise.all(wanted.map(({ font, characters }) => load(font, characters))).then((loaded) => loaded.every(Boolean));
    return await Promise.race([loading, deadline]);
  } finally {
    clearTimeout(timer);
  }
}
