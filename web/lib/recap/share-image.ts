// Turns a share frame into a PNG in the browser (UI §7.5). Client only: both engines read
// the live DOM, and the subset fonts are installed into the page's own document.
import { domToBlob } from "modern-screenshot";
import { snapdom } from "@zumer/snapdom";

/** The two DOM→PNG libraries under trial. Task 15 keeps the winner and deletes this type. */
export type ShareEngine = "modern-screenshot" | "snapdom";
export interface PixelSize { width: number; height: number }

/** A frame is laid out at a third of its image size and exported at 3x, so a 360 px frame gives 1080 px. */
const SCALE = 3;
const FONT_FAMILY = "Recap Noto Sans TC";
const FONT_WEIGHTS = [400, 700, 900] as const;

export const SHARE_FONT_STACK =
  'var(--font-dm-sans), "DM Sans", "Recap Noto Sans TC", "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';

/**
 * Renders `node`, laid out at size/3 CSS px, to a PNG of exactly `size`.
 *
 * Both engines inline the page's web fonts and images themselves, so every image the node
 * shows must be readable cross-origin (it has to come with an Access-Control-Allow-Origin
 * header); one that is not comes out blank.
 */
export async function renderToPng(node: HTMLElement, size: PixelSize, engine: ShareEngine = "modern-screenshot"): Promise<Blob> {
  // A face that is still loading would be measured and embedded as its fallback.
  await document.fonts?.ready;
  if (engine === "snapdom") {
    // snapdom multiplies the CSS size by `scale` and then by `dpr`, which defaults to the
    // screen's, so a 3x phone would come out at 9x. Its toBlob() answers with an SVG unless
    // asked for a PNG, and `invalidate` stops a repeat capture being served from its memo.
    const capture = await snapdom(node, { scale: SCALE, dpr: 1, invalidate: true });
    return capture.toBlob({ format: "png" });
  }
  // The width and height are applied to the node before it is drawn, so the output does not
  // depend on how the browser rounded the node's own box.
  return domToBlob(node, { scale: SCALE, width: size.width / SCALE, height: size.height / SCALE, type: "image/png" });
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
 * How long the font CSS may take. The share panel waits for `loadShareFonts` before it draws the image, so a request that
 * stalls would leave its button disabled for good (Ruling R6).
 */
const FONT_CSS_TIMEOUT_MS = 8000;

/**
 * Loads Noto Sans TC 400/700/900 for `text` as the family "Recap Noto Sans TC". The new name
 * keeps the subset, which holds only these characters, from shadowing an installed Noto
 * Sans TC elsewhere in the stack. Resolves true only when all three weights have loaded, and
 * false instead of throwing when they have not, or when the CSS takes longer than eight
 * seconds; the frame then falls back to the system fonts.
 */
export async function loadShareFonts(text: string): Promise<boolean> {
  try {
    const response = await fetch(cjkSubsetCssUrl(text), { signal: AbortSignal.timeout(FONT_CSS_TIMEOUT_MS) });
    if (!response.ok) return false;
    const css = (await response.text()).replace(/(font-family:\s*)(["']?)Noto Sans TC\2/g, `$1$2${FONT_FAMILY}$2`);
    document.querySelector("style[data-recap-fonts]")?.remove();
    const style = document.createElement("style");
    style.setAttribute("data-recap-fonts", "");
    style.textContent = css;
    document.head.appendChild(style);
    // jsdom has no FontFaceSet; there the style is all there is to wait for.
    const fonts = document.fonts;
    if (!fonts) return true;
    const faces = await Promise.all(FONT_WEIGHTS.map((weight) => fonts.load(`${weight} 16px "${FONT_FAMILY}"`, text)));
    return faces.every((loaded) => loaded.length > 0);
  } catch {
    return false;
  }
}
