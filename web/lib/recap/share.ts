// What a share sends and saves (UI §7.2): the file's name, the card's address and the places the text can go.
// Client-safe: no node module comes in here.
import { SITE_HOST, type ShareSize } from "./config";
import { recapPath, type DeckCardId } from "./views/context";

/** The name a saved image goes by (UI §7.2): `mina-2026-rhythm-story.png`, and for a month `mina-2026-11-rhythm-story.png`. */
export function shareFileName(slug: string, periodId: string, card: DeckCardId, size: ShareSize): string {
  return `${slug}-${periodId}-${card}-${size}.png`;
}

/** The card's address on the site: the recap's page, a month's with `?month=`, opened on the card by its `#id`. */
export function cardUrl(slug: string, periodId: string, card: DeckCardId): string {
  return `https://${SITE_HOST}${recapPath(slug, periodId, card)}`;
}

/**
 * The post boxes of X, Threads and LINE, with `text` in them (UI §7.2). These carry the words and the address and no picture:
 * a picture goes with 「分享圖片」.
 */
export function intentUrls(text: string): { x: string; threads: string; line: string } {
  const query = `text=${encodeURIComponent(text)}`;
  return {
    x: `https://x.com/intent/post?${query}`,
    threads: `https://www.threads.com/intent/post?${query}`,
    line: `https://line.me/R/share?${query}`,
  };
}
