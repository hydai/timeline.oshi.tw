/**
 * The headline of the summary's 400 x 210 image, which is the link preview (UI §8) and the landscape share image of the share
 * panel (UI §7.3). The two draw the same arrangement, and this is the one place the size of the headline is decided, so that they
 * cannot differ: a name that is a line at one is a line at the other.
 */

/**
 * What the column of text on the right of the avatar has of the frame's width, in CSS px: 400, less 14 at each side, the 112 px
 * avatar and the 16 px between the avatar and the text.
 */
const TEXT_WIDTH = 400 - 2 * 14 - 112 - 16;

/** Two lines hold a little less than twice a line, since a word that does not fit moves down whole. */
const TWO_LINES = 1.8;

/**
 * What a text takes of a line, in ems of its font: Chinese and Japanese characters are square, DM Sans's letters and digits are about
 * 0.6 of that, and a space is about a third. A little more than the text really takes, so that a guess that it fits is right.
 */
function emWidth(text: string): number {
  let width = 0;
  for (const char of text) width += char === " " ? 0.3 : char.codePointAt(0)! > 0x2e7f ? 1 : 0.6;
  return width;
}

/**
 * The size, in the frame's CSS px, that a headline is set in (UI §12: a name wraps to two lines at most): 22 while it goes on one
 * line, 18 when it takes two, and 14 for the longest names, which do not go in two at 18. Two lines of any of them leave room for
 * all that is under them: the coverage, the hours, two rows of pills and the address.
 */
export function landscapeHeadlineSize(headline: string): 22 | 18 | 14 {
  const ems = emWidth(headline);
  if (ems * 22 <= TEXT_WIDTH) return 22;
  return ems * 18 <= TWO_LINES * TEXT_WIDTH ? 18 : 14;
}
