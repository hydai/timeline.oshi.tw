import type { ReactNode } from "react";

/**
 * A digit run, the plain space after it and the CJK character that follows: 「9 點」, 「33 場」, 「2026 直」, the 「1 起」 of
 * 「10/1 起」. The copy puts that space between a number and its unit (hydai, 2026-12-09: a lone 「點」 on a line of its own is
 * a defect), and a browser would break a line at it.
 *
 * Two units have two characters, and a line may break between them just as well: the hour, 「小時」, and the anniversary, 「週年」
 * of 「出道 3 週年」. Each is taken whole: 「8 小時」, not 「8 小」 with a lone 「時」 after it, and 「3 週年」, not 「3 週」 with a lone 「年」.
 * The alternatives for them come first, so that 「3 小時」 is one pair and 「2 小朋友」 is still the single character 「2 小」, and
 * 「3 週年」 is one pair and 「2 週末」 is still the single character 「2 週」.
 */
const NUMBER_AND_UNIT = /\d+ (?:小時|週年|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu;

/**
 * Writes `text` so that a line never breaks between a number and its unit. Each pair above goes in a `whitespace-nowrap` span,
 * and everything else stays plain text. The space stays a plain space: a no-break space would change the string, and a
 * test or a screen reader that looks for the view's own string would no longer find it.
 *
 * Nothing else is needed for a date, a decimal or a thousands separator: the browser's line breaking never splits 「10/1」,
 * 「11.6」 or 「1,620」, so only the part after their last digit has to be held. The words around the pairs are balanced by the
 * element that holds them, with `text-balance`.
 *
 * A span is an element of its own to `getByText`, which reads one element's text nodes. Role-name queries and `textContent`
 * see the whole string, so a heading is found by its name, and a split sentence by a test that asks for its whole text.
 */
export function NoBreakUnits({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let from = 0;
  for (const match of text.matchAll(NUMBER_AND_UNIT)) {
    if (match.index > from) parts.push(text.slice(from, match.index));
    parts.push(<span key={match.index} className="whitespace-nowrap">{match[0]}</span>);
    from = match.index + match[0].length;
  }
  if (from < text.length) parts.push(text.slice(from));
  return <>{parts}</>;
}
