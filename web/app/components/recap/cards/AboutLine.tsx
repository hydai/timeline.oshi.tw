/** The words of the footer that are the link, 「怎麼分的，統計方式裡有寫。」 (UI §6.12 and §6.13). */
const LINK_TEXT = "統計方式";

/**
 * The line at the foot of the archetype and the badges, which sends the reader to the part of 統計方式 that says how it is worked
 * out. The sentence is the view's and the address is the view's; the card only makes the words 「統計方式」 the link. It is the
 * page's: an image has nothing to press, so the story and the post leave it out. It is on the night itself, so it is #A5B4CB.
 *
 * The link reaches 44 px with the padding that its negative margin takes back (UI §13). The words are 12 px and a link of 12 px words is
 * 16 px high (measured in Chromium), so the padding is 14 px on each side: the 12 px of `py-3` would make 40. The padding is above
 * and below only: a padding at the sides of an inline link is room inside the sentence, and it would show as a gap on each side of
 * the words. Should the sentence not hold the words, the link follows the sentence.
 */
export function AboutLine({ footer, href }: { footer: string; href: string }) {
  const [before = "", after = ""] = footer.split(LINK_TEXT);
  return (
    <p className="text-[12px] leading-[1.5] text-balance text-[#A5B4CB]">
      {before}
      <a href={href} className="-my-3.5 py-3.5 font-bold whitespace-nowrap text-[#F9A8D4] hover:text-[#FBCFE8]">
        {LINK_TEXT}
      </a>
      {after}
    </p>
  );
}
