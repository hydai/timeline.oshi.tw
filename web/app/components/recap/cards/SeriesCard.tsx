import type { SeriesView } from "@/lib/recap/views/content";
import { NoBreakUnits } from "../NoBreakUnits";
import { BarList } from "./BarList";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { PANEL } from "./panel";

interface Sizes {
  gap: string;
  headline: string;
  panel: string;
}

/**
 * The page is RecapSeries of the design (the headline 30 px). The story's headline is 32 px: 「最常開的是〈深夜雜談〉」 is 352 px on a
 * line, in a body of 312, so it takes two. By the length of the tag in full-width characters, one or two take one line, three to
 * twelve take two, thirteen to twenty-one take three, and twenty-two to twenty-four take four. (Measured in Chromium 151.)
 *
 * The post's is 24 px and keeps it (Ruling R37). It is sized for a short tag: 「最常開的是〈深夜雜談〉」 is 264 px of the 312, one
 * line, and so is any tag of up to five full-width characters, 24 px each. The tag is the VTuber's own words, up to 24 characters,
 * and no size that reads takes a long one on a line, so it wraps, balanced, under HEADLINE, with the tag set apart so that it
 * breaks between its characters (two or three lines; the post has the room, its list is three rows). It is never held to a line
 * with nowrap, which would run it out of the image, and never cut. (Measured in Chromium 151.)
 *
 * In the story frame, whose body is 506 px high, the worst the view can make is three shows and three categories that are all of
 * twenty characters or more, with a tag of the same length in the headline: 564 px at the page's gaps and a list that gives its names
 * 42% of its width. The lists are `wide` in an image (BarList), which takes the names to two lines, and the story's gaps and panel are
 * a little closer than the page's: 486 px, which leaves 10 px under a name of two lines in the identity row, where the identity row
 * takes 11 px more. (Measured in Chromium 156 and WebKit 27.)
 */
const SIZES: Record<CardMode, Sizes> = {
  page: { gap: "gap-3.5", headline: "text-[30px]", panel: "px-4 py-3.5" },
  story: { gap: "gap-2.5", headline: "text-[32px]", panel: "px-3.5 py-3" },
  post: { gap: "gap-2.5", headline: "text-[24px]", panel: "px-3.5 py-3" },
};

/**
 * The headline with the VTuber's own words set apart (Ruling R33). The headline is fixed copy around a show or a category, which
 * a headline's line breaking (HEADLINE) is made for, and a tag of up to 24 characters with no space in it would never break there:
 * it would run out of the card. The words are found by where the headline ends, which is what the view promises of `headlineUser`,
 * so a category that is also in the fixed copy, 「Twitch」, is not mistaken for it. `word-break: normal` lets the words break between
 * characters like any text, and, since it is not `overflow-wrap`, leaves the rest of the headline as it is.
 */
function Headline({ view }: { view: SeriesView }) {
  const at = view.headline.lastIndexOf(view.headlineUser);
  if (at < 0) return <NoBreakUnits text={view.headline} />;
  return (
    <>
      <NoBreakUnits text={view.headline.slice(0, at)} />
      <span data-testid="headline-user" className="[word-break:normal]">
        <NoBreakUnits text={view.headlineUser} />
      </span>
    </>
  );
}

/**
 * The signature show (UI §6.7): the show that ran the most as the headline, then the shows with their sessions, and the categories
 * Twitch has for the VTuber with their hours (the rest are 「其他」). The page has the line under the headline, which says how many
 * times it ran. The story (UI §7.4) is the headline and both lists. The post is the headline and the shows, the top three; for a VTuber
 * who has no shows it is the categories, which are what the story shows then.
 */
export function SeriesCard({ view, mode }: { view: SeriesView; mode: CardMode }) {
  const sizes = SIZES[mode];
  const post = mode === "post";
  // The image has no scrolling: its lists give their names the wide column (BarList), which keeps the longest names to two lines.
  const wide = mode !== "page";
  const shows = view.series.length > 0;
  const categories = view.categories && (!post || !shows) ? view.categories : null;
  return (
    <div className={`flex flex-col ${sizes.gap}`}>
      <p className="text-[13px] font-bold tracking-[0.06em] text-balance text-[#A5B4CB]">{view.label}</p>
      <h2 className={`${sizes.headline} leading-[1.25] font-black ${HEADLINE} text-[#F8FAFC]`}>
        <Headline view={view} />
      </h2>
      {mode === "page" && view.sub !== null && (
        <p className="text-[15px] leading-[1.6] text-balance text-[#CBD5E1]">
          <NoBreakUnits text={view.sub} />
        </p>
      )}
      <div className={`flex flex-col gap-3 rounded-[24px] ${PANEL} ${sizes.panel}`}>
        {shows && <BarList bars={view.series} color="#F472B6" wide={wide} />}
        {categories && (
          <div className="flex flex-col gap-2">
            <p className="text-[12.5px] font-bold text-balance text-[#CBD5E1]">
              <NoBreakUnits text={categories.heading} />
            </p>
            <BarList bars={categories.bars} color="#3B82F6" wide={wide} />
          </div>
        )}
      </div>
    </div>
  );
}
