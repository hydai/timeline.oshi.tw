/**
 * How wide a VTuber's name is, in full-width characters, which is what the cover goes by to decide the size it sets the name in and the room
 * it leaves for it (CoverCard). A CJK character, a kana, a full-width form or an emoji is one. A Latin letter, a digit, a space or a mark is
 * 0.55, a little over what Huninn measures for them, so that a name in Latin letters is never taken for narrower than it is.
 *
 * It is a count of the text and not a measure of the page: what a browser lays out is checked in a browser, and this decides, the same on the
 * page, in the server's render and in an image, what the name is set in. (Ruling R19: the published names run to 22 characters of CJK and
 * Latin, 14.4 wide, and the next to 8.6.)
 */
const WIDE =
  /[ᄀ-ᅟ⺀-〾ぁ-㏿㐀-䶿一-鿿ꀀ-꓏가-힣豈-﫿︰-﹯＀-｠￠-￦\u{1F000}-\u{1FAFF}\u{20000}-\u{3FFFD}]/u;

/** What a character that is not full-width counts for: see above. */
const NARROW = 0.55;

export function nameUnits(name: string): number {
  let units = 0;
  for (const char of name) units += WIDE.test(char) ? 1 : NARROW;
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
