import type { SummaryView } from "@/lib/recap/views/labels";
import { BreakAfterSlashes } from "../BreakAfterSlashes";
import { glueUnits, NoBreakUnits } from "../NoBreakUnits";
import { Sparkle } from "../Sparkle";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { HOLOGRAPHIC_FRAME } from "./holographic";
import { nameTier, nameUnits } from "./nameWidth";
import { PaletteAvatar } from "./PaletteAvatar";

interface Look {
  /**
   * The least height of the card and the links under it, as a `min-height`: the height that the card is drawn at, or, on a page whose screen leaves
   * it less, the screen's height less what the deck keeps. It is a least and never a most (see LOOK): a card whose parts need more is as tall as
   * they need.
   */
  room: string;
  /** The photo's least height, which is its flex basis: it is as tall as that and grows into what the room leaves it. */
  photo: { titled: string; untitled: string };
  /** The size of the channel's initial, which is the photo when the avatar is not there. */
  initial: string;
  /** The padding and the gap of the body, under the photo. */
  body: string;
  no: string;
  name: string;
  label: string;
  /**
   * The title; the title when its name is too wide for a page under 360 px at that size (NARROW_TITLE_UNITS); and the title when its name is too
   * wide for the card at that size (LONG_TITLE_UNITS).
   */
  title: { normal: string; wide: string; long: string };
  /** The star in the pill of the title, in px. */
  star: number;
  /** The 歌回系 sticker on the photo. */
  sticker: string;
  reason: string;
  /** The size of the three numbers, and the size a row takes when one of them has four digits or more (LONG_NUMBER_DIGITS). */
  number: { normal: string; long: string };
  stat: string;
  foot: string;
  /** Where the plate behind the card stands, and the star by its top left: the page's draw them inside its sides under 360 px (LOOK). */
  plate: string;
  corner: string;
}

/**
 * The sizes of each mode. The page and the story are the spec's (§12): the title is the card's big word, in the range of a headline (30 px;
 * the mockup draws it at 26), the three numbers are headline numbers (30; the mockup's 28 is in none of the spec's ranges), the name the lead's 18
 * (the mockup's 22, with the label next to it, is not one of them either), the reason 14, the labels 12 and 13, and the foot the page's least, 11. A
 * post has 450 px and not 640, so its face is the same face smaller, and keeps to the least that an image may have, 10 px, which is 30 px of the
 * picture. A frame is a picture of fixed size and holds no unit of the screen.
 *
 * The photo is the part of the face that gives and takes. Its basis is its least height, and it grows into the room that the card is given. Nothing
 * around it shrinks (the card, the frame and the face are `shrink-0`, and none has a most height), so a card is as tall as its content, the photo
 * at its least included, or taller where it has room: `room` is a least height of the root. Where the content is shorter than the room, the photo
 * takes the rest, so a short screen, a name of two lines with its label under it and a note of two leave the card whole, with a smaller photo and no
 * scroll. Where the content is longer, the card is as tall as it is and the area of the deck scrolls (CardContent), with the face, the foot and
 * the note whole inside their frame and plate. A card that held itself to its room with a most height, and a face that hides its overflow, cut its
 * foot off on a short screen, where the area never overflowed and so never scrolled (the review of Task 12). A card with no title has the room of
 * the title block as well, which goes to the photo (spec §7.10: no placeholder), and a larger least height.
 *
 * The height that the card is drawn at is that of a month whose parts are all one line: the frame (16 px), the photo (222 px on the page, 252 in a
 * story, 160 in a post) and a body of 243 px (208 in a post, which has smaller type): the name with its label beside it, the pill, the reason, the
 * three numbers, and the address and the note on a line each. That is 481 px on the page, 517 with the links under it (16 px of margin and a line
 * of 19.5), 511 in a story and 384 in a post. A body of more lines is paid for by the photo, so the card is one height for every month. The
 * page has the screen's height less 168 px where that is less: the 134 that the deck keeps above and under its card (CardContent: 62 and 72), the 8
 * of the scroller's padding, and the 12 that the links' tap targets reach under their row, which count as the card's scroll too, so a screen of
 * 360 x 640, 375 x 667 or 390 x 660 shows the card and its links whole, with 14 px to spare (measured in Chromium). A frame is a picture of fixed
 * size, and holds no unit of the screen: its body has 614 px in a story and 424 in a post, which the card at its longest body and its least photo
 * (500 and 382 px) does not fill.
 *
 * The three numbers are one row, and the longest stream's label, 「小時的最長一場」, does not wrap (84 px at 12). At 30 px a year of 「1,620」 hours and 「1,150」
 * streams is 8 px wider than the row's 252 at 390 px and 28 wider than its 232 at 320, where the face cut the last character of the label off. A value of
 * four digits or more, which only a year has, sets the row's numbers a size smaller: 26 px, 20 in a post. Two of four digits at 26 px with the label beside
 * them still come to 239 px, and on a page under 360 px they are a step smaller again, 24 px (228 px in the 232 of 320).
 *
 * A page under 360 px is 280 px across at 320, and the card fills it: the plate, 8 px right of the card, and the star, 15 px left of it, ran 4 and 11 px
 * past the card's area there. The page stands the plate 3 px right of the card there, and the star 3 px left of it. From 360 px up the star stands 14 px
 * left of the card, which is the edge of the card's area at 360: 15 px left, it ran 1 px past it there (measured in Chromium and WebKit). A frame is the
 * page at 360, and stands it there too.
 */
const LOOK: Record<CardMode, Look> = {
  page: {
    room: "min-h-[min(calc(100dvh-168px),517px)]",
    photo: { titled: "basis-[112px]", untitled: "basis-[150px]" },
    initial: "text-[72px]",
    body: "gap-2.5 px-4 pt-3 pb-3.5",
    no: "text-[11px]",
    name: "text-[18px]",
    label: "text-[13px]",
    title: { normal: "text-[30px]", wide: "text-[30px] max-[359px]:text-[26px]", long: "text-[26px] max-[359px]:text-[22px]" },
    star: 24,
    sticker: "text-[13px]",
    reason: "text-[14px]",
    number: { normal: "text-[30px]", long: "text-[26px] max-[359px]:text-[24px]" },
    stat: "text-[12px]",
    foot: "text-[11px]",
    plate: "inset-[8px_-8px_-8px_8px] max-[359px]:inset-[8px_-3px_-8px_3px]",
    corner: "-left-[14px] max-[359px]:-left-[3px]",
  },
  story: {
    room: "min-h-[511px]",
    photo: { titled: "basis-[150px]", untitled: "basis-[200px]" },
    initial: "text-[72px]",
    body: "gap-2.5 px-4 pt-3 pb-3.5",
    no: "text-[11px]",
    name: "text-[18px]",
    label: "text-[13px]",
    title: { normal: "text-[30px]", wide: "text-[30px]", long: "text-[26px]" },
    star: 24,
    sticker: "text-[13px]",
    reason: "text-[14px]",
    number: { normal: "text-[30px]", long: "text-[26px]" },
    stat: "text-[12px]",
    foot: "text-[11px]",
    plate: "inset-[8px_-8px_-8px_8px]",
    corner: "-left-[14px]",
  },
  post: {
    room: "min-h-[384px]",
    photo: { titled: "basis-[96px]", untitled: "basis-[140px]" },
    initial: "text-[56px]",
    body: "gap-2 px-3.5 pt-2.5 pb-3",
    no: "text-[10px]",
    name: "text-[15px]",
    label: "text-[11px]",
    title: { normal: "text-[24px]", wide: "text-[24px]", long: "text-[22px]" },
    star: 20,
    sticker: "text-[11px]",
    reason: "text-[12px]",
    number: { normal: "text-[24px]", long: "text-[20px]" },
    stat: "text-[10px]",
    foot: "text-[10px]",
    plate: "inset-[8px_-8px_-8px_8px]",
    corner: "-left-[14px]",
  },
};

/**
 * How wide a title's name may be, in full-width characters (nameUnits), to stay on a line of the pill at the size of a headline. The pill has
 * the card's 252 px less its star, its gap and its padding, which leaves 192 px for the name at 30 px: 6.4 characters. 「1,000 場紀念」 (6.3)
 * fits, and 「2,000 小時紀念」 (7.3) does not, so it is set a size smaller, in the mockup's own 26 px, and not in two lines, which would leave
 * 「紀念」 alone under it. So is a year's archetype of 「全天候」 (6.65) or 「黃金時段」 (7.65): 「黃金時段 × 穩定」, the longest title of all, is 186 px
 * at 26.
 *
 * A page under 360 px wide has a narrower card, and 172 px for the name at 320, where the longest took two lines at 26 px, the year's broken
 * inside a word (「黃金時」 and 「段 × 穩定」). The page sets the long size a step smaller there, 22 px, which holds 「黃金時段 × 穩定」 to one line
 * (157 px). A story and a post are pictures of a fixed size, 300 px for the card, and keep theirs.
 */
const LONG_TITLE_UNITS = 6.4;

/**
 * How wide a title's name may be at the size of a headline on a page under 360 px, which has 172 px for it at 320: 5.7 characters at 30 px. 「500 場紀念」
 * (5.2, 154 px) fits, and 「1,000 場紀念」 (6.3, 180 px) and 「100 小時紀念」 (6.2) broke into two lines there, with 「紀念」 alone under them. A name
 * wider than this and no wider than LONG_TITLE_UNITS is set a step smaller there, 26 px (156 px for 「1,000 場紀念」), and at 30 everywhere else.
 */
const NARROW_TITLE_UNITS = 5.7;

/** The size of a title's name (LOOK): wider than LONG_TITLE_UNITS, wider than NARROW_TITLE_UNITS, or neither. */
function titleSize(name: string): keyof Look["title"] {
  const units = nameUnits(name);
  if (units > LONG_TITLE_UNITS) return "long";
  return units > NARROW_TITLE_UNITS ? "wide" : "normal";
}

/**
 * How many digits make a number long (LOOK): 「1,620」 has four and five characters, and 「11.6」, which is the longest stream's, has three and four, and sits
 * in a column that its label sets the width of anyway.
 */
const LONG_NUMBER_DIGITS = 4;

const digitsOf = (value: string): number => value.replace(/\D/g, "").length;

const LINK = "-my-3 px-1 py-3 whitespace-nowrap text-recap-strong hover:text-recap-ink";

/**
 * The collector's card (spec §7.10), which closes a month's deck and a year's, and is the share image of the period: a photo card in the cover's
 * frame, light, with a plate of the VTuber's own colour behind it. The photo is the avatar, with the number of the card on it. Under it the name
 * and what the title is the title of, the title in an ink pill with a star and what earned it, the three numbers over a dashed line, and the
 * address and the note on the numbers. The title is the one the month earned (spec §9.1) or the year's archetype (§9.2), and the 歌回系 sticker of a
 * karaoke year is read right after it but drawn over the photo's bottom-right corner, tilted, placed against the body that starts where the
 * photo ends. A period with no title has none of the title block, and its photo is taller: no label, no pill, no reason, and no line that says
 * there is none. The page has the two links to how the numbers are counted under the card, not on it, as the card is an image and a link would
 * not be; the story and the post (UI §7.4) are the same face with nothing to press.
 *
 * The name is never cut up to the longest that is published: it is two lines at most, between its words and balanced (HEADLINE),
 * the whole of it in `title`. Only a name beyond that, which no channel has today, is cut to two lines, with the 「…」 that a clamp draws,
 * on an element that holds nothing but text (glueUnits: snapdom draws it on no other). The star by the card and the one in the pill are
 * for the eye (the pill's is the sticker yellow on its ink, the other the palette's accent), and let a click through. Nothing moves.
 */
export function SummaryCard({ view, mode }: { view: SummaryView; mode: CardMode }) {
  const look = LOOK[mode];
  const title = view.title;
  const tier = nameTier(view.name);
  const numberSize = view.stats.some(({ value }) => digitsOf(value) >= LONG_NUMBER_DIGITS) ? look.number.long : look.number.normal;
  return (
    <div data-testid="summary" className={`relative mx-auto flex w-full max-w-[300px] flex-col ${look.room}`}>
      {/* The card, its frame and its face do not shrink and the photo grows into the room (LOOK): no box here is shorter than what is in it. */}
      <div data-testid="summary-card" className="relative flex shrink-0 grow flex-col">
        <span data-testid="summary-plate" aria-hidden="true" className={`pointer-events-none absolute ${look.plate} rounded-[22px] bg-recap-base`} />
        <div data-testid="summary-frame" className={`relative flex shrink-0 grow flex-col rounded-[22px] p-2 ${HOLOGRAPHIC_FRAME}`}>
          <div data-testid="summary-face" className="flex shrink-0 grow flex-col overflow-hidden rounded-[15px] bg-white">
            <div data-testid="summary-photo" className={`relative shrink-0 grow ${look.photo[title === null ? "untitled" : "titled"]}`}>
              <PaletteAvatar
                src={view.avatar}
                name={view.name}
                lazy={mode === "page"}
                className="absolute inset-0 [&_img]:object-[50%_40%]"
                initialSize={look.initial}
              />
              <p
                data-testid="summary-no"
                className={`recap-num-label absolute top-2.5 left-2.5 rounded-full bg-white px-2.5 py-1 ${look.no} leading-[1.3] tracking-[0.08em] whitespace-nowrap text-recap-strong`}
              >
                {view.no}
              </p>
            </div>
            {/* The body is positioned: the sticker of the title is placed against it, over the photo that ends where the body begins. */}
            <div data-testid="summary-body" className={`relative flex flex-none flex-col ${look.body} text-recap-ink`}>
              {/* The label gives a screen reader the headline whole, and the name and the label are two blocks to a browser. */}
              <h2 data-testid="summary-heading" aria-label={view.headline} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span
                  data-testid="summary-name"
                  title={view.name}
                  className={`min-w-0 ${look.name} leading-[1.25] ${HEADLINE}${tier === "beyond" ? " line-clamp-2" : ""}`}
                >
                  {glueUnits(view.name)}
                </span>
                {title !== null && (
                  <span data-testid="summary-label" className={`flex-none ${look.label} leading-[1.3] whitespace-nowrap text-recap-strong`}>
                    <NoBreakUnits text={view.titleLabel} />
                  </span>
                )}
              </h2>
              {title !== null && (
                <div data-testid="summary-title" className="flex flex-col gap-1.5">
                  <p
                    data-testid="summary-pill"
                    className={`inline-flex w-fit max-w-full items-center gap-2 self-start rounded-full bg-recap-ink py-1.5 pr-4 pl-3 ${look.title[titleSize(title.name)]} leading-[1.2] text-[#FDE68A]`}
                  >
                    <Sparkle size={look.star} color="yellow" className="pointer-events-none flex-none" />
                    <span className="min-w-0 text-balance">
                      <NoBreakUnits text={title.name} />
                    </span>
                  </p>
                  {/* Read right after the title, and drawn over the photo's bottom-right corner, 10 px above the body's top edge. */}
                  {title.sticker !== undefined && (
                    <p
                      data-testid="summary-sticker"
                      className={`absolute right-3 bottom-[calc(100%+10px)] rotate-[6deg] rounded-full bg-[#FDE68A] px-2.5 py-1 ${look.sticker} leading-[1.3] whitespace-nowrap text-recap-ink`}
                    >
                      {title.sticker}
                    </p>
                  )}
                  {/* Between words only (spec §12), since a balanced line of Chinese breaks inside a word. A year's reason takes up to two lines, or three where the date that
                      starts it and the clause after it, up to its 「，」, do not fit one line: on the page and in a story 「3/15 起，」 over 「午後、黃金時段和深夜都有播，」 over
                      「平均每週 6.3 場」, and at 320 px 「10/15 起，」 over 「六成的時間在黃金時段播，」 over 「平均每週 4.1 場」. A post's reason takes no more than two: 「3/15 起，午後、黃金時段和深夜都有播，」
                      over 「平均每週 6.3 場」. The list of bands that an all-day year's reason names, 「午後、黃金時段和深夜」 (`keepWhole`), is held whole, the way a name in a lead is
                      (NoBreakUnits' `whole`): a line ends before it or after it and never inside it, and the `<wbr>` that NoBreakUnits writes after the 「，」 before it is the place
                      to break that WebKit needs there. */}
                  <p data-testid="summary-reason" className={`${look.reason} leading-[1.45] text-balance break-keep text-recap-ink`}>
                    <NoBreakUnits text={title.reason} whole={title.keepWhole} />
                  </p>
                </div>
              )}
              {/* The labels do not wrap, so the longest, 「小時的最長一場」, never breaks. A column may shrink (`min-w-0`), which keeps the last one's box
                  inside the row, but its number and label do not shrink with it and run over its edge: the numbers step down a size where one has four
                  digits, for the row to hold them. */}
              <div
                data-testid="summary-stats"
                className="flex items-end justify-between gap-2 border-t-[1.5px] border-dashed border-recap-line pt-2.5"
              >
                {view.stats.map((stat) => (
                  <div key={stat.label} data-testid="summary-stat" className="flex min-w-0 flex-col gap-0.5">
                    <span className={`recap-num ${numberSize} leading-none text-recap-strong`}>{stat.value}</span>
                    <span className={`${look.stat} leading-[1.3] whitespace-nowrap`}>{stat.label}</span>
                  </div>
                ))}
              </div>
              <div data-testid="summary-foot" className={`flex flex-col gap-0.5 ${look.foot} leading-[1.35] text-recap-strong`}>
                <p data-testid="summary-url" className="break-words">
                  <BreakAfterSlashes text={view.url} />
                </p>
                <p data-testid="summary-note" className="text-balance">
                  <NoBreakUnits text={view.note} phrases />
                </p>
              </div>
            </div>
          </div>
        </div>
        <Sparkle size={26} color="accent" className={`pointer-events-none absolute top-1 ${look.corner}`} />
      </div>
      {mode === "page" && (
        <p className="mt-4 flex flex-none items-center justify-center gap-3 text-[13px]">
          <a href="/recap/about" className={LINK}>統計方式</a>
          <span aria-hidden="true" className="text-recap-strong">·</span>
          <a href="/recap/about#report" className={LINK}>數字不對？</a>
        </p>
      )}
    </div>
  );
}
