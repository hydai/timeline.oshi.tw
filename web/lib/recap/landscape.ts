/**
 * The headline of the summary's 400 x 210 image, which is the link preview (UI §8) and the landscape share image of the share
 * panel (UI §7.3). The two draw the same arrangement, and this is the one place the size of the headline is decided, so that they
 * cannot differ: a name that is a line at one is a line at the other.
 */
import { glueUnits, NO_BREAK_SPACE } from "@/app/components/recap/NoBreakUnits";
import type { SummaryView } from "./views/labels";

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

/**
 * Whether the headline goes in two lines at the smallest size, 14 px, as every headline does but the very longest. The lines of one that
 * does are balanced, and one that does not is cut off after two lines and is not (Ruling R42). The link preview is drawn by satori,
 * whose balance does not work with a clamp: it measures the text in lines that the clamp has already cut off after two, so it cannot
 * tell two lines from more, and it shrinks the width to half of the longest line, which cuts off the end of a headline that fits in
 * two lines (「…ライブ的 2026」 loses 「ブ的 2026」). A headline that fits has no clamp to need, and a headline that does not has no balance to
 * have. The landscape share image follows the preview, so that the two break the same headline the same way.
 */
export function landscapeHeadlineFits(headline: string): boolean {
  return emWidth(headline) * 14 <= TWO_LINES * TEXT_WIDTH;
}

/**
 * The headline as it is written for its lines, which is the same for the link preview and the landscape share image (Ruling R42): the
 * name, with each number in it held to its unit by `glueUnits`, and then the period (「的 2026」, 「的 2026 年 11 月」), whose spaces are
 * no-break spaces, so that the period is one piece: a line breaks before it and never inside it, and never leaves a lone 「月」 or 「2026」
 * on a line of its own. The headline may be cut off after two lines, so it is one piece of text and holds no element (Ruling R39).
 *
 * The share image keeps the two characters of 「小時」 and 「週年」 together with a word joiner (Ruling R43). The link preview is drawn by
 * satori, which draws that character as a gap as wide as a space, so it passes the zero width no-break space, which satori draws as
 * nothing. A headline that does not start with the name has no period to keep whole, and is written as a name.
 */
export function landscapeHeadline(view: Pick<SummaryView, "headline" | "name">, options: { joiner?: string } = {}): string {
  const [name, period] = view.headline.startsWith(view.name)
    ? [view.name, view.headline.slice(view.name.length)]
    : [view.headline, ""];
  return glueUnits(name, options) + period.replaceAll(" ", NO_BREAK_SPACE);
}
