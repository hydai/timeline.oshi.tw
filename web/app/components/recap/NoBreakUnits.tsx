import type { ReactNode } from "react";

/**
 * A number, the plain space after it and the CJK character that follows: 「9 點」, 「33 場」, 「2026 直」, and the whole of 「10/1 起」,
 * 「11.6 小時」 and 「1,620 小時」. The copy puts that space between a number and its unit (hydai, 2026-12-09: a lone 「點」 on a line of
 * its own is a defect), and a browser would break a line at it.
 *
 * A number is digits and the groups that follow them after a separator, a comma, a point or a slash: 「1,620」, 「4.1」, 「3/15」. The
 * whole of it is taken, and not only the last group (Ruling R35). A line breaks in the middle of a number where nothing else is
 * left to break at: a headline sets `overflow-wrap: anywhere`, which breaks a run of characters that cannot fit its line, and it
 * split 「5,」 from 「000 小時」 in the name of a badge. A span that is `white-space: nowrap` is not broken that way.
 *
 * Two units have two characters, and a line may break between them just as well: the hour, 「小時」, and the anniversary, 「週年」
 * of 「出道 3 週年」. Each is taken whole: 「8 小時」, not 「8 小」 with a lone 「時」 after it, and 「3 週年」, not 「3 週」 with a lone 「年」.
 * The alternatives for them come first, so that 「3 小時」 is one pair and 「2 小朋友」 is still the single character 「2 小」, and
 * 「3 週年」 is one pair and 「2 週末」 is still the single character 「2 週」.
 *
 * The VTuber's own words, the title of a stream above all, as often write the unit right after the number: 「12月」, 「24小時」. A browser
 * breaks a line between a digit and a CJK character as readily as at a space, and the release check (Task 20) found titles that left
 * 「12」 at the end of one line and 「月」 at the start of the next. So the space is not needed: a number and the CJK character right after
 * it are a pair as well. A letter, a bracket or a symbol after a number is not a unit (「3D」, 「2026【」), and a browser keeps a letter
 * with a digit on its own.
 */
const NUMBER_AND_UNIT = /(\d+(?:[,./]\d+)*)( ?)(小時|週年|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu;

/**
 * Writes `text` so that a line never breaks between a number and its unit, or inside the number. Each pair above goes in a
 * `whitespace-nowrap` span, and everything else stays plain text. The space stays a plain space: a no-break space would change the
 * string, and a test or a screen reader that looks for the view's own string would no longer find it.
 *
 * The words around the pairs are balanced by the element that holds them, with `text-balance`.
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

/** The space that a line does not break at. A browser lays it out as a space. */
export const NO_BREAK_SPACE = " ";

/** U+2060 WORD JOINER: it has no width, and a line does not break on either side of it. */
export const WORD_JOINER = "\u2060";

/**
 * U+FEFF ZERO WIDTH NO-BREAK SPACE: to a line break it is the word joiner's twin (class WJ of the Unicode line breaking rules, which
 * satori follows), and a font draws it with no width. Satori draws U+2060 as a gap as wide as a space, so the link preview, which satori
 * draws, holds the two characters of a unit with this one instead (Ruling R43, check (d)).
 */
export const ZERO_WIDTH_NO_BREAK_SPACE = "\ufeff";

/**
 * The same pairs as `NoBreakUnits`, held in the text itself: the plain space of each pair is a no-break space, and no element is made.
 * For a paragraph that is cut off after some lines (`line-clamp`), which has to hold nothing but text. The share image is drawn by
 * snapdom, and in Chromium it puts the 「…」 of a clamp only on an element with no element inside it: a span for a pair would leave the
 * text cut off with nothing to say so (the review of Task 15, Ruling R39). The attribute that holds the whole text stays plain, and
 * a test or a reader that looks for the view's own words finds them, since both take a no-break space for a space.
 *
 * A pair is held at its space: a line does not break between the number and the character after it. The two characters of 「小時」
 * and 「週年」 are held to each other as well, by a word joiner between them (Ruling R43), as the component's span holds them: a line
 * that broke between them left a lone 「時」 or 「年」 at the start of the next. A unit of one character has no joiner, and neither does
 * the first character of another word that begins with it (「2 小朋友」). The joiner is invisible and a reader takes it for nothing,
 * but it is a character of the text, so the attributes that carry the words whole (`title`, `aria-label`) are written from the plain string.
 * A pair with no space, 「12月」, has no space to make a no-break space of, and the joiner holds its number to its unit as well: 「12⁠月」.
 *
 * `joiner` is what goes between the two characters: the word joiner, and for the link preview the zero width no-break space, which
 * satori draws as nothing where it draws the word joiner as a gap. An empty `joiner` holds a number to its unit at its space, and
 * nothing else.
 */
export function glueUnits(text: string, { joiner = WORD_JOINER }: { joiner?: string } = {}): string {
  return text.replace(
    NUMBER_AND_UNIT,
    (_pair, number: string, space: string, unit: string) => `${number}${space ? NO_BREAK_SPACE : joiner}${[...unit].join(joiner)}`,
  );
}
