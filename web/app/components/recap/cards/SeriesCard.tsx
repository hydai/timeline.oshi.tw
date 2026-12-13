import type { Book, SeriesView } from "@/lib/recap/views/content";
import { charactersOf, glueUnits, heldRuns, NoBreakUnits } from "../NoBreakUnits";
import { Sparkle } from "../Sparkle";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { NameLead, type NameLeadSizes } from "./NameLead";
import { advanceOf, isWide, widthEm } from "./nameWidth";

/** A place on the shelf: the width of its book, and the size its spine is set in, in px, when the name has the room for it (spineOf). */
interface Slot {
  width: string;
  spinePx: number;
}

interface Sizes {
  /** The lead (NameLead): its size for a name of up to 7 full-width characters and for a wider one, and its lines for a name beyond the longest. */
  lead: NameLeadSizes;
  /** The tallest book, in px, for the room under the lead that the fixtures' words take; the shelf gives what more words take back (tallestOf). */
  tallest: number;
  /** The three places on the shelf, and the row they stand in: the gap between them and the room before the first. */
  slots: readonly [Slot, Slot, Slot];
  row: string;
  /** The room at each end of a book that its spine keeps clear, as the class of the top's and in px, and where its bands run, in px off each end. */
  pad: string;
  end: number;
  band: readonly [number, number];
  /** The least size a spine is set smaller to before its name is cut (spineOf): 12 px on the page, and in an image the least of all, 10 px. */
  spineFloor: number;
  /** The stars by the shelf: each one's size, colour and place over it. */
  stars: readonly { size: number; color: "yellow" | "white"; at: string }[];
  /** Whether the mode has Twitch's categories, which a post has not (spec §11). */
  categories: boolean;
}

/**
 * The page is the mockup (year/09-series): a lead at 18 px, the show at 36 px with its bracket hung, the line under it at 16 px, books 64, 56 and
 * 50 px wide with spines of 22, 19 and 18 px, the tallest 230 px, each spine 12 px clear of its book's ends and banded from 5 to 9 px off them, and
 * the categories under the shelf. The story is the page's card as it is at 360 px, but that a spine may be set smaller in it, to 10 px rather than the page's
 * 12, before its name is cut (spineOf), so that a story may keep a letter more of a cut name than the page does: both name the book. A post (spec §11)
 * has the big words and a shorter shelf, the tallest 150 px, and no categories; its books are 52, 46 and 42 px wide with spines of 18, 15 and 15 px,
 * 8 px clear of the ends and banded from 3 to 6 px, so that the shortest book, 53 px, still holds two characters whole. Its spines keep no more of a
 * name than the story's (storyKeeps).
 *
 * The big words are 36 px in every mode, and 30 px where the VTuber's words do not fit a line at 36 (BIG), on two lines at most. Under them, the
 * shelf gives the room of their second line back on the page and in a story, and of each row of pills past two, down to a tallest book of 150 px
 * (tallestOf), whose shortest, 53 px, still holds two characters whole at 13 px.
 *
 * Of the cases measured in a browser, the least room left over in a story is that of a name beyond the longest that is published, whose frame
 * takes 17.5 px more for it and whose lead takes a second line, over a show on two lines and three long categories in four rows of pills: its card is
 * 512.9 px tall, of the body's 518.7, and leaves 5.8 px. A name of the longest that is published (NAME_22) leaves 23.3 px of a story then, and 8.6
 * of a post, which is a post's least: it takes a second line of the lead there too, at 14 px. (Measured in Chromium 151.)
 */
const PAGE: Sizes = {
  lead: { full: "text-[18px]", long: "text-[18px]", clamp: "line-clamp-2" },
  tallest: 230,
  slots: [
    { width: "w-[64px]", spinePx: 22 },
    { width: "w-[56px]", spinePx: 19 },
    { width: "w-[50px]", spinePx: 18 },
  ],
  row: "gap-3 pl-9",
  pad: "pt-3",
  end: 12,
  band: [5, 9],
  spineFloor: 12,
  stars: [
    { size: 26, color: "yellow", at: "top-[56px] right-[20px]" },
    // Under 360 px the card is narrow enough that this star would land on the third book's number, so it keeps to the shelf's right end there.
    { size: 14, color: "white", at: "top-[136px] right-[66px] max-[359px]:right-[8px]" },
  ],
  categories: true,
};

const SIZES: Record<CardMode, Sizes> = {
  page: PAGE,
  // A story is 360 px wide whatever the screen, so its stars stand where the page's do at 360 px, with no step of the screen's width.
  story: {
    ...PAGE,
    spineFloor: 10,
    stars: [
      { size: 26, color: "yellow", at: "top-[56px] right-[20px]" },
      { size: 14, color: "white", at: "top-[136px] right-[66px]" },
    ],
  },
  post: {
    lead: { full: "text-[15px]", long: "text-[14px]", clamp: "line-clamp-1" },
    tallest: 150,
    slots: [
      { width: "w-[52px]", spinePx: 18 },
      { width: "w-[46px]", spinePx: 15 },
      { width: "w-[42px]", spinePx: 15 },
    ],
    row: "gap-2.5 pl-9",
    pad: "pt-2",
    end: 8,
    band: [3, 6],
    spineFloor: 10,
    stars: [
      { size: 20, color: "yellow", at: "top-[34px] right-[24px]" },
      { size: 12, color: "white", at: "top-[92px] right-[72px]" },
    ],
    categories: false,
  },
};

/**
 * The big words, in every mode (spec §12): 36 px, the mockup's, where the VTuber's words fit a line at it (isLong), and otherwise 30 px, the
 * least of the big words' 30 to 40 px, on as many lines as they take up to BIG_LINES. There is no size under it. Their leading is 1.25 (`leading-[1.25]`).
 */
const BIG = { full: { px: 36, size: "text-[36px]" }, long: { px: 30, size: "text-[30px]" } } as const;
const BIG_LEADING = 1.25;

/** The most lines of the VTuber's words in the big words: words that need more at 30 px are cut to these with 「…」. */
const BIG_LINES = 2;

/**
 * The line that the card measures its words and its pills against: a story's card, and a post's, 320 px. The page's card is 280 to 350 px wide, and
 * has the story's layout.
 */
const LINE_PX = 320;

/** The least the tallest book stands, in px: a post's. */
const TALLEST_LEAST = 150;

/**
 * A category's pill, in px, as its classes draw it: its words at 13 px on a line of 18 (`text-[13px] leading-[18px]`), 10 px at each side (`px-2.5`) and
 * 2 px before its hours (`ml-0.5`), and 5 px over and under its words (`py-[5px]`). The pills of a row are 6 px apart (`gap-x-1.5`), and the rows 4 px
 * (`gap-y-1`), which leaves the longest story the room for a fourth row. Two rows are what the fixtures take.
 */
const PILL_PX = 13;
const PILL_LINE_PX = 18;
const PILL_SIDES_PX = 2 * 10 + 2;
const PILL_ENDS_PX = 2 * 5;
const PILL_GAP_PX = 6;
const PILL_ROW_GAP_PX = 4;
const TWO_ROWS_PX = 2 * (PILL_LINE_PX + PILL_ENDS_PX) + PILL_ROW_GAP_PX;

/** The colours of the three books (spec §8.4): the light, the sticker yellow and the accent. */
const COLOURS = ["bg-recap-light", "bg-[#FDE68A]", "bg-recap-accent"] as const;

/** The mark of a spine that is cut, which Huninn draws an em long. */
const ELLIPSIS = "…";

/** The spacing of a spine's characters, the mockup's, which a browser puts after each of them, the last too. */
const SPINE_TRACKING = 0.08;

/**
 * What a cut spine is set smaller to keep, so that the book is told by its name (spec §13): the first four letters of a Latin name, or two characters of a
 * CJK name, which count two letters each (lettersOf). The spine is set smaller for it down to the mode's floor (Sizes.spineFloor) only, and a book too
 * short for it there keeps what fits (spineOf).
 */
const SPINE_LEAST_LETTERS = 4;

/**
 * The characters of `text` as the eye sees them (charactersOf), which a spine is counted by, measured in and cut between: an emoji of several code points is one,
 * and a spine keeps it whole or drops it whole. Cut into code points, a spine would end an emoji that U+200D joins, 「👩」 and 「💻」, as 「👩…」, a flag, which is two regional
 * indicators, as 「🇯…」, and a heart that U+FE0F makes an emoji as 「❤…」: half of a character.
 */
const graphemesOf = (text: string): string[] => charactersOf(text).map(({ segment }) => segment);

/**
 * What makes a character an emoji: a code point of U+1F000 to U+1FAFF, or one that is an emoji by default (`Emoji_Presentation`: 「🎤」, 「✨」, the regional indicators of a
 * flag, the skin tones), or U+FE0F, which asks for the emoji form of the code point before it, or U+20E3, which puts it in a keycap. The range is fixed, and reads no
 * engine's tables of Unicode, which differ: a code point that Node and a newer browser take for an emoji and an older browser does not would be measured by the server
 * and by that browser differently, and the spine cut at another character. The range holds the emoji that are text by default, 「🕊」 (U+1F54A), 「🗨」 (U+1F5E8), 「👁」
 * (U+1F441) and 「🌡」 (U+1F321), which `Emoji_Presentation` leaves out: WebKit 27.2 draws them as it does 「🎤」, 1.380, 1.413 and 1.171 em at 10, 15 and 22 px with the
 * spacing, and Chromium 156 and Chrome 159 an em with it. What `Emoji_Presentation` adds to the range is code points below it, all in the Basic Multilingual Plane, 「✨」
 * (U+2728) among them. A glyph of text in the range, 「🅰」 or 「🂡」, which WebKit 27.2 draws 1.080 and 0.996 em, is measured as an emoji too, a little wider than it is
 * drawn. 「★」, 「☆」, 「♪」 and a heart that no U+FE0F follows are not emoji, and are measured as any other character that is not full-width.
 */
const EMOJI = /[\u{1f000}-\u{1faff}\u{fe0f}\u{20e3}]|\p{Emoji_Presentation}/u;

/** The zero-width joiner, U+200D, which joins the emoji of a sequence into one character. */
const JOINER = "\u{200d}";

/**
 * How far an emoji runs up a spine, in em, before the spacing after it (SPINE_TRACKING): 1.37. An engine draws an emoji as wide as its font and the size give, and the
 * measure is the widest of them, the same in every engine, so that the server's render and every browser cut a spine at the same character, and none draws it past the
 * end of its book, but Firefox with four emoji at the least sizes. With the spacing, at 10, 11, 12, 13, 15, 18 and 22 px: WebKit 27.2 draws every emoji, a microphone,
 * a flag, a keycap, a skin tone and one that is text by default (EMOJI) alike, from 1.125 to 1.444 em, and an em at 100 px. Firefox 153 draws a keycap, and an arrow or
 * a hand that U+FE0F makes an emoji, up to 1.444 em at 11 px, and every other emoji an em, but for those that are text by default with no U+FE0F, 「🕊」, 「🗨」, 「👁」 and
 * 「🌡」: they are 17 px long at 10, 15 and 22 px, 1.780 em at 10 px, 3.3 px past the measure there, and narrower than it from 13 px up. Chrome 159 and Chromium 156 draw
 * a keycap, and an arrow or a hand that U+FE0F makes an emoji, up to 1.381 em at 10 px, and every other emoji an em. The widest, 1.444 em, less the spacing, is 1.364.
 */
const EMOJI_ADVANCE = 1.37;

/**
 * How far one part of a character runs up a spine, in em, with the spacing after it: an emoji as EMOJI_ADVANCE, and any other character as `isWide` and `advanceOf` have it: a
 * full-width character an em, a letter by its first code point, so that a mark on it adds nothing, and any other character 1.2 em.
 */
const partAdvance = (part: string): number => (EMOJI.test(part) ? EMOJI_ADVANCE : isWide(part) ? 1 : advanceOf(part)) + SPINE_TRACKING;

/**
 * How far a character as the eye sees it (graphemesOf) runs up a spine, in em, with the spacing after it. An emoji that U+200D joins is the sum of its parts, split at the
 * joiner, each part measured as a character. WebKit 27.2, Firefox 153 and Chrome 159 draw a sequence that their emoji font has, a woman and a laptop, as one glyph, and one that it has
 * not, a woman and an apple, as its parts: 2.760 em at 10 px in WebKit (2.251 at 22), 2.080 in Firefox and Chrome. Chromium 156 draws each part of every sequence on its own,
 * a woman and a laptop as 2.160 em and a family of four as 4.320. The sum is as wide as the widest of them. Any other character is one part. It is exported for the tests of the measure.
 */
export const spineAdvance = (character: string): number =>
  EMOJI.test(character) && character.includes(JOINER)
    ? character.split(JOINER).reduce((run, part) => run + (part === "" ? 0 : partAdvance(part)), 0)
    : partAdvance(character);

/**
 * Whether the VTuber's words in the big words (a show in its brackets, or a category) are too wide for a line (LINE_PX) at 36 px, with a show's
 * opening bracket hung in the half an em before it: 「〈深夜雜談〉」 is 216 px, a show of 7 characters 324, and 「League of Legends」 322, which is too
 * wide. Such words are set at 30 px, and the site's headline around a category takes the line before them.
 */
function isLong(view: SeriesView): boolean {
  const hang = view.hang ? BIG.full.px / 2 : 0;
  return widthEm(view.headlineUser) * BIG.full.px > LINE_PX + hang;
}

/** What a line may not start with, which a browser keeps on the line before: closing brackets and marks, 「…」 and 「ー」, and the small kana. */
const NO_START = /[)\]}!,.:;?〉》」』】〕）］｝、。，．！？：；…‥ー々ゝゞ・ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ]/u;

/** What a line may not end with, which a browser keeps on the line after: opening brackets. */
const NO_END = /[(\[{〈《「『【〔（［｛]/u;

const SPACE = /\s/u;

/**
 * The pieces of `text` that a line breaks between, as a browser breaks it: after white space, and, unless `keepAll` (`word-break: keep-all`), where a
 * full-width character meets another character; never before a closing mark or after an opening one (NO_START, NO_END), and never inside a run that
 * NoBreakUnits holds, when `held` says that it draws the text (heldRuns). A piece is a list of what a line may break between when the piece alone is
 * wider than a line: its characters, and its held runs whole. A browser breaks in a few more places, after a hyphen, so lines counted from these
 * pieces are not fewer than its own, kerning apart (linesOf).
 */
function piecesOf(text: string, { keepAll, held }: { keepAll: boolean; held: boolean }): string[][] {
  const units: string[] = [];
  let from = 0;
  for (const [start, end] of held ? heldRuns(text) : []) {
    units.push(...text.slice(from, start), text.slice(start, end));
    from = end;
  }
  units.push(...text.slice(from));
  const pieces: string[][] = [];
  let last = "";
  for (const unit of units) {
    const first = [...unit][0]!;
    const opens = pieces.length === 0
      || (!SPACE.test(first) && !NO_START.test(first) && !NO_END.test(last) && (SPACE.test(last) || (!keepAll && (isWide(last) || isWide(first)))));
    if (opens) pieces.push([unit]);
    else pieces.at(-1)!.push(unit);
    last = [...unit].at(-1)!;
  }
  return pieces;
}

/**
 * How many lines `pieces` take at `px` px in lines of `width` px, the first of them `hang` px wider, filled as a browser fills them: with as many pieces as
 * fit, the white space at the end of a line hanging past it, and a piece wider than a whole line broken where it may be, as `overflow-wrap: anywhere`
 * breaks it (HEADLINE). The widths are Huninn's advances (widthEm), which a browser's kerning narrows for a word as a rule, but for the few pairs that
 * Huninn kerns apart (ASCII_ADVANCES); and balancing a text (`text-balance`) evens its lines out, but keeps their number.
 */
function linesOf(pieces: string[][], px: number, width: number, hang = 0): number {
  let lines = 1;
  let room = (width + hang) / px;
  let run = 0;
  const wrap = () => {
    lines += 1;
    room = width / px;
    run = 0;
  };
  for (const piece of pieces) {
    const text = piece.join("");
    if (run > 0 && run + widthEm(text.trimEnd()) > room) wrap();
    if (run + widthEm(text.trimEnd()) <= room) {
      run += widthEm(text);
      continue;
    }
    for (const unit of piece) {
      if (run > 0 && run + widthEm(unit.trimEnd()) > room) wrap();
      run += widthEm(unit);
    }
  }
  return lines;
}

/**
 * How many lines the VTuber's words take in the big words: one where they fit a line at 36 px (isLong), and otherwise as many as they take at 30 px, as
 * Big draws them. A show's first line has its bracket hung in the half an em before it. A category's lines are those after the site's own: its first
 * word shares the site's line only where it is short enough, at 30 px, to fit the 59 px that 「在 Twitch 上最常播」 leaves, and the lines are then fewer.
 */
function wordLines(view: SeriesView): number {
  if (!isLong(view)) return 1;
  return linesOf(piecesOf(view.headlineUser, { keepAll: false, held: true }), BIG.long.px, LINE_PX, view.hang ? BIG.long.px / 2 : 0);
}

type Pill = NonNullable<SeriesView["categories"]>["pills"][number];

/** How wide a pill is on one line, in px: its name, a space and its hours at 13 px, and its sides. */
const pillWidth = (pill: Pill): number => widthEm(`${pill.name} ${pill.hours}`) * PILL_PX + PILL_SIDES_PX;

/**
 * How tall the pills stand, in px, in a story's line: in rows as a browser wraps them (`flex-wrap`), each as tall as its tallest pill, and 4 px apart. A
 * pill wider than the line takes a row of its own, and as many lines in it as its words take there: they break at their spaces alone (`break-keep`), and
 * the hours are held to their unit.
 */
function pillsHeight(pills: Pill[]): number {
  let height = 0;
  let row = { width: 0, height: 0 };
  for (const pill of pills) {
    const width = Math.min(pillWidth(pill), LINE_PX);
    const lines = pillWidth(pill) <= LINE_PX ? 1 : linesOf(
      [...piecesOf(`${pill.name} `, { keepAll: true, held: false }), ...piecesOf(pill.hours, { keepAll: true, held: true })], PILL_PX, LINE_PX - PILL_SIDES_PX,
    );
    if (row.width > 0 && row.width + PILL_GAP_PX + width > LINE_PX) {
      height += row.height + PILL_ROW_GAP_PX;
      row = { width: 0, height: 0 };
    }
    row = { width: row.width + (row.width > 0 ? PILL_GAP_PX : 0) + width, height: Math.max(row.height, lines * PILL_LINE_PX + PILL_ENDS_PX) };
  }
  return height + row.height;
}

/**
 * How tall the tallest book stands, in px. `sizes.tallest`, 230 px on the page and in a story, is the mockup's, for the room under the lead
 * that the fixtures' words take: the big words on a line, and two rows of pills. The shelf gives the room of a line that is really more than that back,
 * to the whole pixel under: a second line of the VTuber's words, 37.5 px at 30 px (wordLines), and each row of pills past two, 32 px (pillsHeight). The
 * tallest book is never under 150 px, which is a post's whatever its words take: it has no pills, and no room to give.
 */
function tallestOf(view: SeriesView, sizes: Sizes, lines: number): number {
  const words = (Math.min(lines, BIG_LINES) - 1) * BIG.long.px * BIG_LEADING;
  const pills = sizes.categories && view.categories ? Math.max(0, pillsHeight(view.categories.pills) - TWO_ROWS_PX) : 0;
  return Math.max(TALLEST_LEAST, Math.floor(sizes.tallest - words - pills));
}

/**
 * What the spine of a book says, at `size` px in `room` px of it: the whole name when it fits, or as much of it as fits before 「…」, and no more than
 * `most` characters of it (storyKeeps). A character is as the eye sees it (graphemesOf): the spine keeps an emoji of several code points whole or drops it whole.
 * The card measures the name from the size alone (spineAdvance), the same on the page, in the server's render and in an image, so that a spine is never cut
 * by its book's edge instead. The shelf's label says the whole name.
 */
function spineText(name: string, size: number, room: number, most: number): string {
  const fits = room / size;
  const characters = graphemesOf(name);
  if (characters.length <= most && characters.reduce((run, character) => run + spineAdvance(character), 0) <= fits) return name;
  let run = spineAdvance(ELLIPSIS);
  let kept = "";
  for (const character of characters.slice(0, most)) {
    run += spineAdvance(character);
    if (run > fits) break;
    kept += character;
  }
  return `${kept.trimEnd()}${ELLIPSIS}`;
}

/**
 * How many letters a run of a name is, as SPINE_LEAST_LETTERS counts them: an emoji (EMOJI) or a full-width character (`isWide`) is two, a space none, and any other
 * character one. An emoji of several code points is one character, and two letters, and so is one that U+200D joins, whatever its parts.
 */
const lettersOf = (text: string): number =>
  graphemesOf(text).reduce((letters, character) => letters + (/\s/u.test(character) ? 0 : EMOJI.test(character) || isWide(character) ? 2 : 1), 0);

/**
 * The spine of a book, and the size it is set in. The target is SPINE_LEAST_LETTERS: the name is set at `from` px, the slot's size, when it fits there or
 * a cut there keeps that much of it, and otherwise at the largest size, a pixel smaller at a time, at which it does; a name of fewer letters is kept whole
 * the same way. The floor is `floor` px: a book too short for the target there keeps what fits at the floor, 「VAL…」 or 「WW…」. A post's spine keeps
 * no more than `most` characters of the name (storyKeeps), and its target is no more than they are. A character is as the eye sees it (graphemesOf).
 */
function spineOf(name: string, from: number, floor: number, room: number, most = Infinity): { text: string; px: number } {
  const least = Math.min(SPINE_LEAST_LETTERS, lettersOf(graphemesOf(name).slice(0, most).join("")));
  let px = from;
  let text = spineText(name, px, room, most);
  while (text !== name && lettersOf(text.slice(0, -ELLIPSIS.length)) < least && px > floor) {
    px -= 1;
    text = spineText(name, px, room, most);
  }
  return { text, px };
}

/**
 * How many characters of a book's name a post's spine may keep (spec §11): a post shows no more than a story, so its spine keeps no more of a name than
 * the story's spine of the book, where that cuts it. A post's book is shorter, but its spine is smaller and its ends are nearer, so that it would keep
 * more otherwise: 「深夜雜談與…」 against the story's 「深夜雜談…」 in the edge year. The count is of characters as the eye sees them (graphemesOf), the unit that
 * the post's spine is cut in (spineText): an emoji of several code points is one.
 */
function storyKeeps(view: SeriesView, lines: number, book: Book, index: number): number {
  const story = SIZES.story;
  const px = Math.round(book.height * tallestOf(view, story, lines));
  const { text } = spineOf(book.name, story.slots[index]!.spinePx, story.spineFloor, px - 2 * story.end);
  return text === book.name ? Infinity : graphemesOf(text.slice(0, -ELLIPSIS.length)).length;
}

/**
 * The two thin bands at the ends of a spine (spec §8.4), of the ink at 20%, from `from` to `to` px off its top and its bottom. They are a gradient
 * over the book's colour: an image draws a gradient, and no shadow.
 */
function bands([from, to]: readonly [number, number]): string {
  const ink = "var(--recap-ink-20)";
  return `linear-gradient(transparent ${from}px, ${ink} ${from}px, ${ink} ${to}px, transparent ${to}px, transparent calc(100% - ${to}px), `
    + `${ink} calc(100% - ${to}px), ${ink} calc(100% - ${from}px), transparent calc(100% - ${from}px))`;
}

/**
 * The big words with the VTuber's own set apart. The site's headline is fixed copy around a category, which a headline's line breaking
 * (HEADLINE) is made for, and a show of up to 24 characters with no space in it would never break there: it would run out of the card. The words are
 * found by where the big words end, which is what the view promises of `headlineUser`, so a category that is also in the fixed copy, 「Twitch」, is
 * not mistaken for it. `word-break: normal` lets the words break between characters like any text, and, since it is not `overflow-wrap`, leaves the
 * rest as it is.
 */
function Big({ view }: { view: SeriesView }) {
  const at = view.big.lastIndexOf(view.headlineUser);
  if (at < 0) return <NoBreakUnits text={view.big} />;
  return (
    <>
      {at > 0 && <NoBreakUnits text={view.big.slice(0, at)} />}
      <span data-testid="headline-user" className="[word-break:normal]">
        <NoBreakUnits text={view.headlineUser} />
      </span>
    </>
  );
}

/**
 * A book on the shelf: its number over it, and the book, as tall as `px`, with its name up its spine, set smaller or cut to fit (spineOf), and to no more
 * than `most` characters of it.
 */
function Shelved({ book, slot, colour, px, sizes, most }: { book: Book; slot: Slot; colour: string; px: number; sizes: Sizes; most: number }) {
  const spine = spineOf(book.name, slot.spinePx, sizes.spineFloor, px - 2 * sizes.end, most);
  return (
    // The column is as wide as its book, so the books keep their places, and a number wider than its book that can break, 「不到 1 小時」, takes a second
    // line. One that cannot, 「1,100 小時」 over the 64 px book, widens its column to its own 69 px, which moves the books after it along by the 5 px
    // more (measured in Chromium 151).
    <div className="flex w-min flex-col items-center">
      <p data-testid="book-value" className="recap-num-label mb-1 w-full text-center text-[14px] leading-[18px] text-balance break-keep">
        <NoBreakUnits text={book.value} />
      </p>
      <div
        data-testid="book"
        aria-hidden="true"
        title={spine.text === book.name ? undefined : book.name}
        style={{ height: `${px}px`, backgroundImage: bands(sizes.band) }}
        className={`flex justify-center overflow-hidden rounded-[6px_6px_2px_2px] ${sizes.pad} ${slot.width} ${colour} text-recap-ink`}
      >
        <span style={{ fontSize: `${spine.px}px` }} className="leading-none tracking-[0.08em] whitespace-nowrap [writing-mode:vertical-rl]">
          {spine.text}
        </span>
      </div>
    </div>
  );
}

/**
 * The series (spec §8.4): a lead that says who, the show the VTuber ran the most set large with its opening bracket hung in the margin, so that its
 * words line up with the lead, and the line under it that says how often it ran. Then the top three shows as books on a shelf, the light, the sticker
 * yellow and the accent: each grows from the shelf as tall as its sessions against the tallest's, never under 35% of it, with its name up its
 * spine, set smaller and then cut with 「…」 where the spine has no room for it (spineOf), and its count over it (§13). The shelf is one image for a
 * screen reader, which its label names whole, book by book; the spines, the plank and the stars are for the eye alone (§14). Under the shelf are
 * Twitch's categories, the top three and the rest, as white pills. A VTuber with no show has the site's headline in the big words, which has no
 * bracket to hang, the top three categories on the shelf by hours, and no pills, which would say them again.
 *
 * The lead carries the VTuber's name (NameLead): it is whole for every name that is published, up to the longest, and a name beyond that
 * cuts it. The lead and the big words break as a headline does (HEADLINE), with the VTuber's own words set apart (Big). The heading is named by the
 * headline, the sentence that a share says. The colours are the palette's roles, through the surface's own tokens, and the fixed ones: the sticker
 * yellow of the second book and a star, and white. Nothing on the card moves.
 */
export function SeriesCard({ view, mode }: { view: SeriesView; mode: CardMode }) {
  const sizes = SIZES[mode];
  const big = isLong(view) ? BIG.long : BIG.full;
  const lines = wordLines(view);
  const tallest = tallestOf(view, sizes, lines);
  const hung = view.hang ? " -indent-[0.5em]" : "";
  // Words of more than BIG_LINES lines are cut to them with 「…」, and a pointer that rests on them is told them whole: a show's are the big words, and a
  // category's follow the site's line, so the heading keeps two lines, or three. Cut words are text alone, held by word joiners (glueUnits), as release
  // 1's cut titles are (NightCard): an image draws the 「…」 of a cut only into an element that holds nothing but text (snapdom 3.10.0 cuts such an element
  // itself, and draws any other as the clone lays it out, here balanced over three lines and clipped to two, with no 「…」). A show, the VTuber's own
  // words alone, breaks between any characters, as they do (Big), so that the lines that are cut are full: `break-keep` left 「〈Apex」 alone on the first
  // line of 「〈Apex 深夜雜談與歌回的長篇特別企劃第二季完全收錄版〉」. A category's heading holds the site's line too, which `break-keep` keeps whole: under
  // `word-break: normal` it was balanced as 「在 Twitch 上最常」 and 「播 Five Nights at」 (both in Chromium 151). The bracket that NoBreakUnits would
  // hold is past the cut.
  const cut = lines <= BIG_LINES ? "" : view.hang ? " line-clamp-2" : " line-clamp-3";
  const words = cut && view.hang ? HEADLINE.replace("break-keep", "[word-break:normal]") : HEADLINE;
  return (
    <div data-testid="series" className="relative flex flex-col text-surface-fg">
      <NameLead text={view.lead} name={view.name} sizes={sizes.lead} testid="series-lead" />
      <h2 aria-label={view.headline} title={cut ? view.big : undefined} className={`${big.size} leading-[1.25] ${words}${hung}${cut}`}>
        {cut ? glueUnits(view.big) : <Big view={view} />}
      </h2>
      {view.sub !== null && (
        <p className="mt-1 text-[16px] leading-[1.4] text-balance break-keep">
          <NoBreakUnits text={view.sub} />
        </p>
      )}
      <div data-testid="series-shelf" role="img" aria-label={view.shelfLabel} className="relative mt-4">
        <div className={`flex items-end ${sizes.row}`}>
          {view.books.map((book, index) => (
            <Shelved
              key={book.name}
              book={book}
              slot={sizes.slots[index]!}
              colour={COLOURS[index]!}
              px={Math.round(book.height * tallest)}
              sizes={sizes}
              most={mode === "post" ? storyKeeps(view, lines, book, index) : Infinity}
            />
          ))}
        </div>
        <div data-testid="shelf-plank" aria-hidden="true" className="mx-2.5 h-[9px] rounded-[3px] bg-recap-light" />
        {sizes.stars.map((star) => (
          <Sparkle key={star.at} size={star.size} color={star.color} className={`absolute ${star.at}`} />
        ))}
      </div>
      {sizes.categories && view.categories !== null && (
        <div className="mt-4">
          <p className="text-[13px] leading-[1.4] text-balance break-keep">
            <NoBreakUnits text={view.categories.heading} />
          </p>
          <ul className="mt-1.5 flex flex-wrap gap-x-1.5 gap-y-1">
            {view.categories.pills.map((pill) => (
              <li key={pill.name} className="rounded-[14px] bg-white px-2.5 py-[5px] text-[13px] leading-[18px] text-balance break-keep text-recap-ink">
                <span className="break-keep wrap-anywhere">{pill.name}</span>{" "}
                <span className="ml-0.5 text-recap-strong">
                  <NoBreakUnits text={pill.hours} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
