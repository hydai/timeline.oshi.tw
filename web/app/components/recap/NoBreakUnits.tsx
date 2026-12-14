import type { ReactNode } from "react";

/**
 * The characters of a Chinese numeral: 「一」 to 「九」, 「兩」, the zero in both of its forms, and the places 「十」, 「百」, 「千」 and 「萬」. A run of them is
 * one numeral: 「十二」, 「一百二十」. The tests read the list from here, so that a character added to it is tried by them as well.
 */
export const CHINESE_NUMERALS = "零〇一二兩三四五六七八九十百千萬";

/**
 * The units of two characters, which a number or a numeral takes whole: the hour, 「小時」, and the anniversary, 「週年」. They come first in the
 * expressions that follow, before the single characters that begin them: 「3 小時」 is one pair, and 「2 小朋友」 is the single character 「2 小」.
 */
export const TWO_CHARACTER_UNITS: readonly string[] = ["小時", "週年"];

/**
 * The units of one character that a Chinese numeral takes: the measure words and the units of time that the copy and the VTuber's own words put
 * after a numeral. 「成」 and 「半」 are the platform card's share words (「一成」 to 「九成」, 「一半」: `tenthsWords`), and 「級」 is the one of the badges'
 * 「最高的一級」. A unit added here is held to a numeral by the tests as well.
 */
export const CHINESE_UNITS = "場天次週個年月日號點位種段張首集分成半級";

/**
 * A number, the plain space after it and the CJK character that follows: 「9 點」, 「33 場」, 「2026 直」, and the whole of 「10/1 起」,
 * 「11.6 小時」 and 「1,620 小時」. The copy puts that space between a number and its unit (hydai, 2026-12-09: a lone 「點」 on a line of
 * its own is a defect), and a browser would break a line at it.
 *
 * A number is digits and the groups that follow them after a separator, a comma, a point or a slash: 「1,620」, 「4.1」, 「3/15」. The
 * whole of it is taken, and not only the last group. A line breaks in the middle of a number where nothing else is
 * left to break at: a headline sets `overflow-wrap: anywhere`, which breaks a run of characters that cannot fit its line, and it
 * split 「5,」 from 「000 小時」 in the name of a badge. A span that does not wrap is not broken that way.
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
const ARABIC_AND_UNIT = new RegExp(
  String.raw`(\d+(?:[,./]\d+)*)( ?)(${TWO_CHARACTER_UNITS.join("|")}|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])`,
  "u",
);

/**
 * A Chinese numeral and the unit after it: the 「一場」 of 「最長的一場」, the 「一年」 of 「這一年」, 「兩個」, 「四成」, the whole of 「十二月」, and the 「三十分」 of
 * 「三十分鐘」 (hydai, 2026-12-11, option A: a Chinese numeral stays with its unit, by the same rule as an Arabic number). The about page's
 * 「最長的一場播了」 broke as 「最長的一」 and 「場播了」 at 360 px.
 *
 * A Chinese numeral is itself a Han character, and it begins common words (「一起」, 「一定」, 「一樣」, 「一直」, 「一路」), so its unit is not any Han
 * character, as an Arabic number's is: it is one of a closed list (CHINESE_UNITS). A word that is not a numeral and a unit holds nothing: 「一起」,
 * 「統一」, 「一路」, 「兩邊」, 「一刻」, and the 「週一」 of 「週一到週日」. A run of numerals is held whole, as the digits of a number are: 「十二月」 is one pair.
 *
 * The two units of two characters come first, as an Arabic number's do: 「兩小時」 and 「三週年」 are one pair each, and 「一週末」 is still the single
 * character 「一週」. 「小」 is not a unit by itself, so 「兩小朋友」 holds nothing, where 「2 小朋友」 holds 「2 小」. Chinese copy puts no space between a
 * numeral and its unit, so none is taken: 「一 場」 holds nothing. 「一個半小時」 holds 「一個」, and not 「半小時」, which has no numeral before it.
 */
const CHINESE_AND_UNIT = new RegExp(`([${CHINESE_NUMERALS}]+)(${TWO_CHARACTER_UNITS.join("|")}|[${CHINESE_UNITS}])`, "u");

/**
 * Both kinds of pair in one expression, so that `heldRuns` and `glueUnits` cannot disagree about what a pair is. A match has the groups of one
 * kind and none of the other: an Arabic number's three (the number, the space, the unit) or a Chinese numeral's two (the numerals, the unit). A
 * place is only ever one kind, since a Chinese numeral begins at a character that no Arabic number does, and a pair that an Arabic number begins
 * is what it was: its unit is the character after its space, a numeral among them.
 */
const NUMBER_AND_UNIT = new RegExp(`${ARABIC_AND_UNIT.source}|${CHINESE_AND_UNIT.source}`, "gu");

/**
 * What `replace` hands its callback for a match of NUMBER_AND_UNIT: the match, then the five groups, of which a match captures those of one kind
 * and leaves the other kind's `undefined`. TypeScript does not know the groups of a regular expression, so this says it, and the callback of
 * `glueUnits` is checked against it: its branch for one kind cannot read the groups of the other.
 */
type PairGroups =
  | [pair: string, number: string, space: string, unit: string, numerals: undefined, measure: undefined]
  | [pair: string, number: undefined, space: undefined, unit: undefined, numerals: string, measure: string];

/**
 * Writes `text` so that a line never breaks between a number, or a Chinese numeral, and its unit, or inside the number, or before a closing
 * bracket 〉, or before a slash that has a space before it, or before a middle dot that stands between two phrases (heldRuns). Each such run goes
 * in a span that does not wrap, and everything else stays plain text. The space stays a plain space:
 * a no-break space would change the string, and a test or a screen reader that looks for the view's own string would no longer find it.
 *
 * The span is `white-space: pre` and not `nowrap`. WebKit (27.2) lays out a line as if a nowrap span were narrower by the space inside
 * it, so a line too long by less than that space stays one line and runs past its box: the fix PR of the release check found
 * 「最常在早上 10 點開台」 6 px wider than its 280 px box at 320 px, which made the card scroll sideways, and other lines up to 5 px past
 * theirs at 320 to 390 px. A pre span does not wrap either and WebKit measures it whole; it keeps its white space as written, which
 * is one plain space in a number's run and, in a bracket's, what the VTuber's words have there. Chromium lays out both alike.
 *
 * The words around the pairs are balanced by the element that holds them, with `text-balance`.
 *
 * A sentence's phrases meet after its 「，」 and its 「、」, and its lines break there and not inside a phrase (spec §12): the element that holds it
 * keeps the characters of a phrase together (`break-keep`), and Chromium and WebKit still break such a line after the marks, as CSS has them do
 * (keep-all holds letters together, and not punctuation), where plain text follows the mark (measured for the 「，」 in Chromium 156 and WebKit 27.2); before a held run
 * (heldRuns) that a full-width mark stands right before, Chromium 156, Chrome 159 and Firefox 153 break and WebKit 27.2 does not. The text has no `<wbr>` after a mark
 * but the one before such a run (below): a `<wbr>` lets a line break wherever it stands, even before a closing mark, so one after the 「，」 of 「，」」 would let a line
 * begin with the 「」」.
 *
 * A note of facts joined by middle dots, 「非官方統計 · 算到 12/31 · YouTube 全年」, is held phrase by phrase with `phrases`: each phrase is one span, with its dot at
 * the end of it, and the plain space after each dot is the one place where a line breaks (heldRuns). Held by its dots alone, the note broke inside a phrase
 * on real data: 「YouTube」 at the end of a line with its date at the start of the next, and 「僅」 alone before 「YouTube」. A phrase does not wrap inside itself,
 * so one wider than its line would run past it: the widest of the notes' phrases, 「YouTube 和 Twitch 1/1 起」 of a year that stops early, is about 12 em
 * (widthEm), and the narrowest line that holds a note, the page's at 320 px, is about 21.
 *
 * A text that `whole` names, the VTuber's name in a lead (NameLead, and the leads of TotalsCard, StampsCard and HighlightCard), is held whole wherever it
 * stands, a name of two spellings a spelling at a time (heldRuns): where it does not fit on a line, the whole of it goes to the next. A lead names only a
 * name whose spellings fit its narrowest line (heldName), since a span that does not wrap runs out of a line that is narrower than it.
 *
 * Right before a held run goes a `<wbr>`, a place where a line may break, when a full-width mark stands right before it and the run does not begin with a mark that a
 * line may end with (breaksBefore). WebKit does not break between a 「，」 and the held run after it under `keep-all`, so it kept the run on the line of the 「，」 and broke
 * the words after the run instead. A year's reason that starts on 10/15, at 320 px, is 「10/15 起，六成的時間在黃金時段播，」 over 「平均每週 4.1 場」 in WebKit 27.2, its
 * first line 8.5 px past its 232 px box, where Chromium 156 breaks after the first 「，」: 「10/15 起，」 over 「六成的時間在黃金時段播，」 over 「平均每週 4.1 場」. With
 * the `<wbr>` before the held 「六成」 WebKit draws the lines that Chromium does. The name that `whole` holds is a held run like any other, before its first spelling.
 * Without the `<wbr>` WebKit drew, in the archetype card at 360 px, 「2026 年，<name>的直播型態」 over 「是」, and at 320 px 「…<name>最常」 over 「在」 in the rhythm card, 「…<name>一共」
 * over 「播了」 in the totals card and 「…<name>最常」 over 「開的是」 in the series card, where Chromium breaks after the 「，」: 「2026 年，」 over 「<name>…」. With the `<wbr>` WebKit
 * draws the lines that Chromium does. None goes where no such mark stands: at the start of the text, after white space, where a line breaks
 * already, after an opening bracket or quote, which a line does not end with, after a letter or a digit, or after one of `)` `]` `}` `”` `’` `»` and `›`, after which
 * Chromium 156 does not break; nor before a run that begins with a closing bracket or a mark of any width, which a line does not begin with. The highlight's crossed
 * lines put the name right after a 「是」 or a 「讓」, and under `keep-all` neither engine breaks between it and the name, held
 * or not, so the two stay on one line where they fit. A `<wbr>` between them gave the line a place to break, and it took it: with a name of 14 full-width
 * characters on a 280 px line at 18 px, 「是」 over 「<name>在」 over 「timeline 上的」, where without it the lines were 「是<name>」 and 「在 timeline 上的」
 * (Chromium 156 and WebKit 27.2).
 *
 * A span is an element of its own to `getByText`, which reads one element's text nodes. Role-name queries and `textContent`
 * see the whole string, so a heading is found by its name, and a split sentence by a test that asks for its whole text.
 */
export function NoBreakUnits({ text, phrases, whole = "" }: { text: string; phrases?: boolean; whole?: string }) {
  const parts: ReactNode[] = [];
  let from = 0;
  for (const [start, end] of heldRuns(text, { phrases, whole })) {
    if (start > from) parts.push(text.slice(from, start));
    // The place to break goes where the run begins, which is where the first of the runs that it merges begins (heldRuns).
    if (breaksBefore(text, start)) parts.push(<wbr key={`break-${start}`} />);
    parts.push(<span key={start} className="whitespace-pre">{text.slice(start, end)}</span>);
    from = end;
  }
  if (from < text.length) parts.push(text.slice(from));
  return <>{parts}</>;
}

/** The closing bracket the copy puts after the VTuber's own words: 「最常開的是〈深夜雜談〉」. */
const CLOSING_BRACKET = "〉";

/**
 * How many characters before a closing bracket stay on its line. The bracket is most often the last character of the text, so they
 * make the shortest last line a break can leave, and no last line may be one or two characters, punctuation included.
 */
const HELD_BEFORE_BRACKET = 2;

/** The slash between the two spellings of a name, with a space on each side of it: 「汐月ミナ / Shiozuki Mina」. */
const SLASH = "/";

/** How many characters before such a slash stay on its line: one is enough to keep the slash off the start of the next. */
const HELD_BEFORE_SLASH = 1;

const WHITE_SPACE = /^\s+$/u;

/** A slash with white space before it, somewhere in a text: the one test of the text before it is cut into characters. */
const SPACED_SLASH = /\s\//u;

/** The white space after a slash that has white space before it: where a name of two spellings breaks, 「愛海ヒソラ / Manaumi Hisora」. */
const SPACES_AFTER_SPACED_SLASH = /(?<=\s\/)\s+/gu;

/**
 * A middle dot between two phrases, 「非官方統計 · 算到 12/31」: a character, spaces after it, the dot, and a space after the dot. The dot belongs to
 * the phrase before it, since Chinese typesetting does not start a line with a separating dot (間隔號): a line breaks after it, at the space, and never
 * before it, where the next line would start with it. The run takes the character before its spaces with the letters and digits before that character,
 * 「YouTube ·」 and not its 「e」, which a browser would shape apart from the rest of the word, and of a CJK phrase its last character, 「計 ·」; the rest of
 * the phrase is left to break where it would, unless the text is held phrase by phrase (`phrases`). A dot that touches a word, 「3·4」, a katakana middle
 * dot, 「ミナ・シヅキ」, a dot with nothing but spaces before it, and a dot with no space after it, as at the end of the text, are not a separator. The
 * match is the spaces and the dot; the first group is the last code point before the spaces with the letters and digits before it, which `glueUnits` leaves as
 * they are and which `dotRunsOf` starts the run from, as it says there.
 */
const SEPARATOR_DOT = /(?<=([\p{Script=Latin}\p{N}]*\S))( +)·(?= )/gu;

/**
 * A character as the eye sees one, where a browser has no Intl.Segmenter: a flag's two regional indicators, or a code point with the
 * marks, variation selectors, skin tones and tags that ride on it and the code points that zero-width joiners join to it. Cut into
 * code points instead, 〈歌枠❤️〉 was held by 「❤️〉」 alone (Copilot's review of the fix PR), and 👩\u200d💻 was cut in two.
 */
const GRAPHEME = /\p{RI}\p{RI}|\P{M}(?:\p{M}|\p{EMod}|[\u{E0020}-\u{E007F}]|\u200d\P{M})*|[\s\S]/gu;

/**
 * The characters of `text` with where each starts, an emoji of several code points as one. Next.js builds for Firefox from 111, which
 * has Intl.Segmenter only from 125, so a browser that has none gets GRAPHEME's cut, and the module asks for it only when it needs it.
 */
export function charactersOf(text: string): Array<{ segment: string; index: number }> {
  if (typeof Intl.Segmenter === "function") return [...new Intl.Segmenter("zh-Hant", { granularity: "grapheme" }).segment(text)];
  return [...text.matchAll(GRAPHEME)].map((match) => ({ segment: match[0], index: match.index }));
}

/** A character made of nothing but letters and digits, the ones that SEPARATOR_DOT reads before the last code point of a dot's phrase. */
const LETTER_OR_DIGIT = /^[\p{Script=Latin}\p{N}]+$/u;

/**
 * The run of each middle dot between two phrases (SEPARATOR_DOT) of `text`, as [start, end) in order: the character before the dot's spaces with the letters and
 * digits before it, the spaces and the dot, 「YouTube ·」. The pattern reads code points, and what it reads last of an emoji of several is not the emoji: the second
 * emoji that a joiner joins, a flag's second letter, a keycap's enclosing mark or a skin tone. A run that began at the pattern's group could cut the emoji in two,
 * one half in the span and the other outside it, and stop short of the letters and digits before the emoji, which the run takes before a single code point,
 * 「Mina🎤 ·」. So the run begins at the start of the character that holds the first code point of the group, and takes the letters and digits right before that
 * character.
 */
function dotRunsOf(text: string): Array<[number, number]> {
  const dots = [...text.matchAll(SEPARATOR_DOT)];
  if (dots.length === 0) return [];
  const characters = charactersOf(text);
  return dots.map((dot): [number, number] => {
    const start = dot.index - dot[1]!.length;
    let first = characters.filter(({ index }) => index <= start).length - 1;
    while (first > 0 && LETTER_OR_DIGIT.test(characters[first - 1]!.segment)) first--;
    return [characters[first]!.index, dot.index + dot[0].length];
  });
}

/**
 * The phrases of `text`, as [start, end) in order: the facts that a note joins with middle dots, cut where a line may break. Each separator dot
 * (SEPARATOR_DOT) ends the phrase before it, and the next phrase begins where the spaces after that dot end; the last is the text after the last dot's
 * spaces. A text with no separator is one phrase, and an empty text has none. The spaces after a dot are in no phrase: they are the one place where a line
 * breaks.
 *
 * Which side of the line a dot goes to in a text held by its phrases is decided here and nowhere else: it goes with the phrase before it, since a line does
 * not start with a separating dot. `heldRuns` holds each phrase whole and `glueUnits` writes the spaces inside it as no-break spaces, and neither knows which
 * side a dot is on.
 */
function phrasesOf(text: string): Array<[number, number]> {
  const phrases: Array<[number, number]> = [];
  let start = 0;
  for (const { index, 0: spacesAndDot } of text.matchAll(SEPARATOR_DOT)) {
    const end = index + spacesAndDot.length;
    phrases.push([start, end]);
    start = end;
    while (start < text.length && text[start] === " ") start++;
  }
  if (start < text.length) phrases.push([start, text.length]);
  return phrases;
}

/**
 * The spellings of a name, as [start, end) in order, as `whole` holds them: a name of two spellings, 「愛海ヒソラ / Manaumi Hisora」, has two, the slash
 * with the first, so that the white space after the slash stays where the name breaks, as the slash's own run has it (HELD_BEFORE_SLASH). Any other
 * name is one spelling, and an empty one has none. Which name a lead holds is decided by the width of these (heldName).
 */
export function spellingsOf(name: string): Array<[number, number]> {
  const spellings: Array<[number, number]> = [];
  let from = 0;
  for (const { index, 0: spaces } of name.matchAll(SPACES_AFTER_SPACED_SLASH)) {
    spellings.push([from, index]);
    from = index + spaces.length;
  }
  spellings.push([from, name.length]);
  return spellings.filter(([start, end]) => end > start);
}

/** Where `whole` stands in `text`, each place where it starts, in order; an empty `whole` stands nowhere. */
function placesOf(text: string, whole: string): number[] {
  const places: number[] = [];
  if (whole === "") return places;
  for (let at = text.indexOf(whole); at >= 0; at = text.indexOf(whole, at + whole.length)) places.push(at);
  return places;
}

/** Each place where `whole` stands in `text`, as [start, end) in order, to hold whole: a spelling at a time (spellingsOf). */
function wholeRuns(text: string, whole: string): Array<[number, number]> {
  const spellings = spellingsOf(whole);
  return placesOf(text, whole).flatMap((at) => spellings.map(([start, end]): [number, number] => [at + start, at + end]));
}

/** A mark that a line may end with, and may not begin with: the 「，」, 「、」, 「。」, 「：」, 「；」, 「！」 and 「？」 of the copy, and a closing bracket or quote, of any width. */
const LINE_ENDING_MARK = /[，、。：；！？\p{Pe}\p{Pf}]/u;

/**
 * The blocks of the full-width forms: CJK Symbols and Punctuation (U+3000 to U+303F), CJK Compatibility Forms and Small Form Variants (U+FE30 to U+FE6F), and Halfwidth
 * and Fullwidth Forms (U+FF00 to U+FFEF).
 */
const FULL_WIDTH_FORMS = /[\u{3000}-\u{303f}\u{fe30}-\u{fe6f}\u{ff00}-\u{ffef}]/u;

/**
 * Whether a line may break right before the held run that starts at `start`: when a full-width mark that a line may end with (LINE_ENDING_MARK in FULL_WIDTH_FORMS)
 * stands right before it, and the run does not begin with a mark that a line may end with, of any width. The `<wbr>` is for WebKit, which does not break between such a
 * mark and a held run (the doc of NoBreakUnits). Measured on a line of 110 px under `keep-all` with 「中文中文」, a mark and a held run, 「24 小時」 or 「Mina 歌回」, and no
 * `<wbr>`: Chromium 156, Chrome 159 and Firefox 153 break before the run after each of `，、。：；！？` and of the closing brackets and marks `）」』〉》】〕〗〙〛］｝｠｣`, and WebKit
 * 27.2 after none of them, though it breaks after every one with a `<wbr>`. None of the three breaks after `)`, `]`, `’`, `»` or `›`; Firefox 153 alone breaks after
 * `}`, and Chrome 159 alone after `”`. A `<wbr>` after an ASCII bracket or a curly quote would give the engines that do not break there a break that they do not make,
 * so it goes after a full-width mark only; the closing brackets and marks of the blocks that were not measured go with their block. None stands after anything else:
 * not at the start of the text, which has no line before it, not after white space, where a line breaks already, and not after an opening bracket or quote, which would
 * be left at the end of a line. Nor after a letter or a digit: the highlight's crossed lines put the name right after a 「是」 or a 「讓」, where neither engine breaks
 * between the two under `keep-all`, and a place to break there could leave the 「是」 alone on its line (the doc of NoBreakUnits). Nor before a run that begins with a
 * closing bracket or a mark, of any width, which a line does not begin with: the run of the closing bracket 〉 begins two characters before it (HELD_BEFORE_BRACKET), so
 * in `歌回，，」〉` it is `，」〉`, right after another 「，」, and a place to break between the two would begin a line with the second.
 */
function breaksBefore(text: string, start: number): boolean {
  if (start === 0) return false;
  const before = text[start - 1]!;
  return LINE_ENDING_MARK.test(before) && FULL_WIDTH_FORMS.test(before) && !LINE_ENDING_MARK.test(text[start]!);
}

/**
 * The runs of `text` that a line must not break inside, as [start, end) in order: each number, or Chinese numeral, with its unit, each
 * closing bracket with the two characters before it, and each middle dot that stands between two phrases with the word before it
 * (SEPARATOR_DOT). The bracket closes the VTuber's own words, a show's name or a game's, and a name with no space in
 * it, 〈pokemonfirered〉, has nowhere to break but where `overflow-wrap: anywhere` (a headline's) breaks a word that does
 * not fit its line, which is anywhere at all: the release check (Task 20) found 「〉」 alone on the last line of one at 360 px. That
 * break takes no notice of a word joiner (Chromium 156 and WebKit 27.2 broke before it all the same), and it never breaks a span that
 * does not wrap.
 * Held to one character, the bracket still made a last line of 「d〉」, so it is held to two (HELD_BEFORE_BRACKET): 「ed〉」.
 *
 * A slash with a space before it is held to the character before that space as well (HELD_BEFORE_SLASH), so that a name of two spellings,
 * 「汐月ルナル / Shiotsu Runaru」, breaks after its slash and not before it: a line broke at the space before the slash and started with it
 * (the review of the whole branch). A slash with no space before it, 「3/15」 or an address, is not one that a line breaks before.
 *
 * A middle dot between two phrases is held to what comes before it as well, since a line does not start with a separating dot in Chinese
 * typesetting: the note 「非官方統計 · 算到 12/31 · YouTube 全年」 breaks after a dot, at the space, and a line never starts with one. The held
 * run is the last word before the dot, its spaces and the dot, 「計 ·」 or 「YouTube ·」; where a number's pair comes before it, the two are one
 * run, 「512 小時 ·」. An emoji of several code points before the dot is one character: the run begins with all of it, and with the letters and digits before
 * it, as it does before a single code point (dotRunsOf).
 *
 * With `phrases` the text is held phrase by phrase as well (phrasesOf), for a note of facts joined by middle dots: each phrase is one run, 「非官方統計 ·」,
 * 「算到 12/31 ·」, 「僅 YouTube 5/27 起 ·」, so that a line breaks only at the space after a dot, and never inside a phrase, between 「僅」 and 「YouTube」 or
 * between 「YouTube」 and its date. The runs above that fall inside a phrase are one with it, and a dot is held by its phrase alone, and not by the run of the
 * word next to it. Without `phrases` the runs are exactly those above.
 *
 * With `whole` every place where that text stands is held as well (wholeRuns), with the runs inside it: the VTuber's name in a lead (NameLead, and the
 * leads of TotalsCard, StampsCard and HighlightCard), which a line broke at its separator dot on real data, one half of the name on each line. A name of
 * two spellings is held a spelling at a time (spellingsOf), 「愛海ヒソラ /」 and 「Manaumi Hisora」, and still breaks after its slash: held as one, the
 * longest name that is published would take a line of its own. A number's or a numeral's pair that crosses the edge of a spelling, one that overlaps it without lying
 * inside it, is not held at all: its digit or numeral, or its unit, is the name's own, and makes no pair with the character on the other side of the edge. A name that
 * ends with a digit would otherwise take the 「的」 after it as the pair 「2的」, and its span would be a character wider than heldName measured it. Nor is the pair cut
 * to the part outside the name, which holds nothing alone. A pair that lies inside a spelling is one run with it, and one that only touches its edge is a run of its own.
 * The run of a mark that crosses the edge, a middle dot, a closing bracket or a slash, is one run with the name, since a line does not start with the mark; so is a phrase.
 *
 * A character is taken whole, an emoji of several code points with it. A space is not one of the two: it is held with them, so that
 * 「〈深夜雜談 〉」 holds 「雜談 〉」 and not a space and the bracket. A run that overlaps a number's run is one run with it: 「〈歌枠 3 週年〉」
 * holds 「3 週年〉」, and 「〈一場夢〉」 holds 「一場夢〉」.
 *
 * A paragraph that holds nothing but text (glueUnits) can hold no bracket so: no character keeps that break away. The series card counts the lines
 * of the VTuber's words with these runs whole, as they are drawn (SeriesCard).
 */
export function heldRuns(text: string, { phrases = false, whole = "" }: { phrases?: boolean; whole?: string } = {}): Array<[number, number]> {
  const names = wholeRuns(text, whole);
  // A pair that overlaps a spelling of `whole` without lying inside it crosses its edge, and is not held: its digit or numeral, or its unit, is the name's own.
  const crossesName = ([start, end]: [number, number]) => names.some(([from, to]) => start < to && from < end && (start < from || to < end));
  const runs: Array<[number, number]> = [...text.matchAll(NUMBER_AND_UNIT)]
    .map((match): [number, number] => [match.index, match.index + match[0].length])
    .filter((pair) => !crossesName(pair));
  // With the phrases, the phrase that a dot is in holds it, and phrasesOf alone says which side of the line the dot is on.
  if (phrases) runs.push(...phrasesOf(text));
  else runs.push(...dotRunsOf(text));
  runs.push(...names);
  if (text.includes(CLOSING_BRACKET) || SPACED_SLASH.test(text)) {
    const characters = charactersOf(text);
    characters.forEach(({ segment, index }, at) => {
      const spaced = segment === SLASH && at > 0 && WHITE_SPACE.test(characters[at - 1]!.segment);
      const toHold = segment === CLOSING_BRACKET ? HELD_BEFORE_BRACKET : spaced ? HELD_BEFORE_SLASH : 0;
      if (toHold === 0) return;
      let start: number | null = null;
      for (let before = at - 1, held = 0; before >= 0 && held < toHold; before--) {
        if (WHITE_SPACE.test(characters[before]!.segment)) continue;
        start = characters[before]!.index;
        held++;
      }
      if (start !== null) runs.push([start, index + segment.length]);
    });
  }
  runs.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const [start, end] of runs) {
    const last = merged.at(-1);
    if (last && start < last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

/** The space that a line does not break at. A browser lays it out as a space. */
export const NO_BREAK_SPACE = "\u00a0";

/** U+2060 WORD JOINER: it has no width, and a line does not break on either side of it. */
export const WORD_JOINER = "\u2060";

/**
 * U+FEFF ZERO WIDTH NO-BREAK SPACE: to a line break it is the word joiner's twin (class WJ of the Unicode line breaking rules, which
 * satori follows), and a font draws it with no width. Satori draws U+2060 as a gap as wide as a space, so the link preview, which satori
 * draws, holds the two characters of a unit with this one instead.
 */
export const ZERO_WIDTH_NO_BREAK_SPACE = "\ufeff";

/** The plain spaces between a character and a slash: the space of 「ル /」 in 「汐月ルナル / Shiotsu Runaru」. */
const SPACES_BEFORE_SLASH = /(?<=\S) +(?=\/)/gu;

/**
 * The same pairs as `NoBreakUnits`, held in the text itself: the plain space of each pair is a no-break space, and no element is made.
 * The closing bracket that the component holds to the two characters before it is left as it is: no character in the text holds it (heldRuns).
 * For a paragraph that is cut off after some lines (`line-clamp`), which has to hold nothing but text. The share image is drawn by
 * snapdom, and in Chromium it puts the 「…」 of a clamp only on an element with no element inside it: a span for a pair would leave the
 * text cut off with nothing to say so (the review of Task 15). The attribute that holds the whole text stays plain, and
 * a test or a reader that looks for the view's own words finds them, since both take a no-break space for a space.
 *
 * A pair is held at its space: a line does not break between the number and the character after it. The two characters of 「小時」
 * and 「週年」 are held to each other as well, by a word joiner between them, as the component's span holds them: a line
 * that broke between them left a lone 「時」 or 「年」 at the start of the next. A unit of one character has no joiner, and neither does
 * the first character of another word that begins with it (「2 小朋友」). The joiner is invisible and a reader takes it for nothing,
 * but it is a character of the text, so the attributes that carry the words whole (`title`, `aria-label`) are written from the plain string.
 * A pair with no space, 「12月」, has no space to make a no-break space of, and the joiner holds its number to its unit as well: 「12\u2060月」.
 * A Chinese numeral is held to its unit the same way, by the joiner alone, since Chinese copy has no space there: 「一\u2060場」. A numeral
 * is an ideograph and a line may break between any two of them, which it may not between digits, so every character of the pair is held to
 * the next one: 「十\u2060二\u2060月」, and the 「三\u2060十\u2060分」 of 「三\u2060十\u2060分鐘」. Both are the component's pairs: its span holds the
 * run whole, whatever it is made of.
 *
 * `joiner` is what goes between the two characters: the word joiner, and for the link preview the zero width no-break space, which
 * satori draws as nothing where it draws the word joiner as a gap. An empty `joiner` holds a number to its unit at its space, and the spaces
 * of a slash and of a middle dot, and nothing else.
 *
 * The spaces before a slash that has a character before them are no-break spaces, as the component holds that character to the slash: a
 * name of two spellings, 「汐月ルナル / Shiotsu Runaru」, breaks after its slash, and no line starts with it. The spaces before a middle dot that
 * stands between two phrases (SEPARATOR_DOT) are no-break spaces as well, whatever the joiner is, since a no-break space holds the dot to the
 * character before it as a span does, and the space after the dot stays plain: a line may break after the dot, at that space, and never before
 * it, since a line does not start with a separating dot.
 *
 * With `phrases` the text is held phrase by phrase (phrasesOf), as the component holds it with its own `phrases`: every plain space inside a phrase is a
 * no-break space, and the only plain spaces left are the ones between two phrases, next to a separator dot, where a line breaks. The spaces of a phrase are
 * written after its pairs and its slashes, so that the joiner is still put inside 「11.6 小時」, whose space is a plain one until then. The CJK characters inside a
 * phrase are held by what holds words where the text is drawn, `break-keep` in a share frame and `keepWords` in the link preview (OgImages.tsx), and not by this.
 */
export function glueUnits(text: string, { joiner = WORD_JOINER, phrases = false }: { joiner?: string; phrases?: boolean } = {}): string {
  if (phrases) {
    // The phrases are written from the last to the first, so that what one gains, a joiner, does not move the ones before it. What lies between them stays as it is.
    return phrasesOf(text).reduceRight(
      (glued, [start, end]) => glued.slice(0, start) + glueUnits(glued.slice(start, end), { joiner }).replaceAll(" ", NO_BREAK_SPACE) + glued.slice(end),
      text,
    );
  }
  return text
    .replace(
      NUMBER_AND_UNIT,
      // A Chinese numeral's pair has no `number`: its characters, those of the numerals and the unit alike, are joined to each other.
      (...match) => {
        const [, number, space, unit, numerals, measure] = match as PairGroups;
        return number === undefined ? [...numerals, ...measure].join(joiner) : `${number}${space ? NO_BREAK_SPACE : joiner}${[...unit].join(joiner)}`;
      },
    )
    .replace(SPACES_BEFORE_SLASH, (spaces) => NO_BREAK_SPACE.repeat(spaces.length))
    .replace(SEPARATOR_DOT, (spacesAndDot) => `${NO_BREAK_SPACE.repeat(spacesAndDot.length - 1)}·`);
}
