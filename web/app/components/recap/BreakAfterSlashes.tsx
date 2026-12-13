import { Fragment, type ReactNode } from "react";

/** The place right after a slash, between it and the character that follows. */
const AFTER_SLASH = /(?<=\/)/u;

/** The character that begins the query of an address: the 「?」 of 「?month=11」. */
const QUERY_START = "?";

/**
 * A run of hyphens with the character after it, 「-m」 of 「shiozuki-mina」: what a line does not break inside, since a browser breaks after a hyphen as it does in a word.
 * A run is held whole to the character after its last hyphen, so that none of its hyphens is left with a break after it. The group makes `split` give the runs back
 * between the text around them, at the odd indexes. A hyphen that ends the path is no match, as it has nothing after it to hold: a query after it begins with a 「?」,
 * which a line does not break before, and the end of the text has no break to take.
 */
const HYPHENS_AND_NEXT = /(-+[^-])/u;

/** The class of a span that a line does not break inside, the one that `NoBreakUnits` holds its runs in. */
const HELD = "whitespace-pre";

/** A piece of the path, with each run of hyphens in a span that does not wrap, and the text around the runs as it is. */
function holdHyphens(piece: string): ReactNode[] {
  return piece.split(HYPHENS_AND_NEXT).map((part, index) => (index % 2 === 1 ? <span key={index} className={HELD}>{part}</span> : part));
}

/**
 * Writes an address so that a line breaks after a slash, and inside a slug only where it must: a `<wbr>` stands right after every 「/」 of its path. 「timeline.oshi.tw/recap/2026/mina」 is
 * four pieces, 「timeline.oshi.tw/」, 「recap/」, 「2026/」 and 「mina」, so a line may end with a slash and none begins with one. Two kinds of run are held, each in a span
 * that does not wrap: each hyphen of the path with the character after it, and the query, from its 「?」 to the end.
 *
 * Chromium and WebKit have no place to break after a slash, so the address was one run that `overflow-wrap` broke wherever the line ran out: on a channel
 * with a long slug the collector's card broke it inside the slug and left a letter or two alone on the last line. With a place after each slash, a slug
 * that does not fit moves to the next line whole, and `overflow-wrap` is left to break only a slug that is longer than a whole line.
 *
 * The helper adds no other place to break: not at the dots of the host, and not at a dot, an underscore or a percent sign of the slug. A browser has two places
 * of its own in an address, though, and on real data it took both. One is after a 「?」 (class EX of the Unicode line breaking rules): a month's address broke as
 * 「timeline.oshi.tw/recap/2026/mina?」 over 「month=11」. The other is after a hyphen, as in a word: 「timeline.oshi.tw/recap/2026/lily-」 over 「linglan」. A reader cannot
 * tell the hyphen of an address from one that a line break adds, so the address follows the usual rule for setting a URL: break it after a slash, never at a hyphen.
 * The query is held to the slug before it, and each hyphen to the character after it, and a line then breaks after the last slash and moves 「lily-linglan?month=10」
 * whole, as a year's address moves its slug.
 *
 * Only these runs are held. The rest of a slug is plain text, so a slug longer than a whole line is still broken by `overflow-wrap`, and a hyphen in the query is
 * held with the query, not a second time.
 *
 * A `<wbr>` and a span are elements and hold no character, so the text is still the address itself: `textContent`, a copy of the text and a test that looks
 * for the address find it whole, as they would not with a zero-width space or a word joiner between its pieces. The share image is drawn from the same
 * elements, so its address has the same places to break. The link preview is drawn by satori, which has rules of its own, and does not use this.
 */
export function BreakAfterSlashes({ text }: { text: string }) {
  const queryAt = text.indexOf(QUERY_START);
  const path = queryAt === -1 ? text : text.slice(0, queryAt);
  const query = queryAt === -1 ? "" : text.slice(queryAt);
  return (
    <>
      {path.split(AFTER_SLASH).map((piece, index) => (
        <Fragment key={index}>
          {holdHyphens(piece)}
          {piece.endsWith("/") && <wbr />}
        </Fragment>
      ))}
      {query !== "" && <span className={HELD}>{query}</span>}
    </>
  );
}
