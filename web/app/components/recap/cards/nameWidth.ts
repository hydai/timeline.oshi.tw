/**
 * How wide a VTuber's name is, in full-width characters, which is what the cover goes by to decide the size it sets the name in and the room
 * it leaves for it (CoverCard), and the cards that carry the name after it (nameTier). A CJK character, a kana, a full-width form or an emoji
 * is one. A Latin letter, a digit, a space or a mark is 0.55.
 *
 * It is a count of the text and not a measure of it. 0.55 is about what Huninn draws a lower-case letter in (0.53 em on average), but it
 * under-reads Huninn's digits (0.613 em) and its capitals (0.678 on average, M 0.943, W 0.987), so a name in capitals or digits is wider than it
 * counts: 「MONSTER HUNTER」 counts 7.7 and is 9.5 em. The tiers that the count decides are calibrated by the names that are published instead
 * (they run to 22 characters of CJK and Latin, 14.4 wide, and the next to 8.6), and what a browser lays out is checked in a browser.
 * It decides the same on the page, in the server's render and in an image. Text that a card must fit to a line or a spine is measured in
 * Huninn's own advances (widthEm).
 *
 * The ranges are written as escapes and not as the characters that they begin and end with: four of the ends (U+A4CF, U+FAFF, U+FE6F and
 * U+FF00) are code points that have no character, which an editor shows as nothing.
 */
const WIDE =
  /[\u{1100}-\u{115F}\u{2E80}-\u{303E}\u{3041}-\u{33FF}\u{3400}-\u{4DBF}\u{4E00}-\u{9FFF}\u{A000}-\u{A4CF}\u{AC00}-\u{D7A3}\u{F900}-\u{FAFF}\u{FE30}-\u{FE6F}\u{FF00}-\u{FF60}\u{FFE0}-\u{FFE6}\u{1F000}-\u{1FAFF}\u{20000}-\u{3FFFD}]/u;

/** What a character that is not full-width counts for: see above. */
const NARROW = 0.55;

/** Whether a character is full-width, by the reckoning above: a CJK character, a kana, a full-width form or an emoji. */
export const isWide = (char: string): boolean => WIDE.test(char);

export function nameUnits(name: string): number {
  let units = 0;
  for (const char of name) units += isWide(char) ? 1 : NARROW;
  // Hundredths: the sum of 0.55s must not read 7.000000000000001 against a threshold of 7.
  return Math.round(units * 100) / 100;
}

/** The widest name that is set in the full size, which is 18 px on the page: 126 px, a line of the photo card at 360 x 640 (153 px) with room to spare. */
export const FULL_SIZE_UNITS = 7;

/** The widest name that is never cut: the longest published is 14.4, and a name of up to this takes two lines at the smaller size. */
export const LONGEST_UNITS = 15;

/** `full`: the size of the mockup. `long`: smaller, with the room of a second line. `beyond`: longer than any that is published, and cut to two lines. */
export type NameTier = "full" | "long" | "beyond";

export function nameTier(name: string): NameTier {
  const units = nameUnits(name);
  if (units > LONGEST_UNITS) return "beyond";
  return units > FULL_SIZE_UNITS ? "long" : "full";
}

/**
 * Huninn's advance of each printable ASCII character, from the space to the tilde, in thousandths of an em: how far a Latin letter, a digit or a
 * mark runs along its line, and up a spine, where it lies on its side as Latin text in vertical writing does.
 *
 * Where they come from: Huninn 1.003 (`1.003;jftw;Huninn-Regular`, 1,000 units to the em), as next/font/google serves it to the page (Next
 * 16.3.8). They were measured in Chromium 151 (151.0.7922.34), each character's advance as the browser lays it out at a large size, and they are
 * the font's own advance widths, its hmtx table, in every one of the 111 slices that next/font serves (checked 2026-12-12). A browser kerns most
 * of the pairs that Huninn kerns closer, by up to 0.145 em, and the ten words measured were 0.06% to 2.5% narrower than the sums of their
 * advances; but it kerns 102 of the 9,025 pairs apart, 「YY」 by 0.049 em and 「TV」 by 0.036, so a run of those is a little wider than its sum
 * (measured in Chromium 151 over every pair). Measure them again when the font changes: another version of Huninn, another source of it, or
 * another font.
 */
export const ASCII_ADVANCES = [
  293, 274, 403, 598, 602, 795, 715, 217, 305, 305, 407, 549, 254, 398, 254, 433, 613, 613, 613, 613, 613, 613, 613, 613, 613, 613, 254, 254, 566, 695,
  566, 485, 877, 729, 677, 679, 733, 623, 594, 739, 737, 278, 455, 654, 563, 943, 784, 793, 656, 793, 695, 602, 595, 740, 678, 987, 655, 624, 623, 314,
  433, 314, 512, 647, 319, 549, 616, 521, 616, 553, 373, 616, 595, 243, 248, 532, 243, 896, 595, 594, 616, 616, 374, 469, 373, 595, 518, 773, 528, 524,
  486, 336, 247, 336, 623,
] as const;

/**
 * How far a character runs along its line, in em: Huninn's advance for printable ASCII (ASCII_ADVANCES) and for 「…」, which it draws an em long, an
 * em for a full-width character (isWide), and 1.2 em for any other, which a fallback font may draw: 「♪」, 「★」 and 「’」 run 1.18 em there (measured
 * in Chromium). It is the width a character takes on a line of text, and the length it runs up a spine, where a full-width character stands upright
 * and the rest lie on their side.
 */
export function advanceOf(char: string): number {
  const code = char.codePointAt(0)!;
  if (code >= 0x20 && code <= 0x7e) return ASCII_ADVANCES[code - 0x20]! / 1000;
  return char === "…" || isWide(char) ? 1 : 1.2;
}

/** How wide a run of text is, in em: the sum of its characters' advances (advanceOf), which a browser draws a word a little narrower than, as a rule. */
export const widthEm = (text: string): number => [...text].reduce((em, char) => em + advanceOf(char), 0);
