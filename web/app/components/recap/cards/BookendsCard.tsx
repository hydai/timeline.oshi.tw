import { ExternalLink } from "lucide-react";
import type { BookendItem, BookendsView } from "@/lib/recap/views/basics";
import { glueUnits, NoBreakUnits } from "../NoBreakUnits";
import { Sparkle } from "../Sparkle";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { StreamPicture } from "./StreamPicture";

/** What a polaroid is drawn with, by the mode, and for a card of two streams or of one. */
interface Look {
  /** The paper: its width, and the room between its edge and what it holds. */
  paper: string;
  /** The washi tape on its top edge. */
  tape: string;
  /** The picture's box, where the avatar stands in it when the stream has no thumbnail, and the size of the channel's initial in the avatar. */
  picture: string;
  avatar: string;
  initial: string;
  caption: string;
  title: string;
  /** The title's clamp. */
  clamp: string;
}

interface Sizes {
  /** The headline of two streams, and of one. */
  headline: string;
  single: string;
  two: Look;
  one: Look;
  /** The two stars: the accent one by the headline and the gold one by the line, with where each stands. */
  stars: readonly [number, number];
  starAt: readonly [string, string];
  /**
   * The line that joins the polaroids: its box, how far its right edge reaches into the last polaroid, how its drawing is narrowed (the page's,
   * under 360 px), and where the count stands in it.
   */
  line: string;
  lineEnd: string;
  drawing: string;
  between: string;
  /** The room between the headline and the first polaroid, and between the two polaroids. */
  top: string;
  rows: string;
}

/**
 * Spec §12 sets the sizes, the mockup (month/07-bookends) the rest: a headline at 32 px, a polaroid 200 px wide with its picture 100 px high (the
 * mockup's 112, shorter so that two polaroids, each with the link to its stream, fit the 488 px that the narrowest screen leaves a card: 478 px
 * of them, 10 to spare), a caption at 15 px and a title at 12 px, in one line as the mockup's is. A card of one stream has the room, so its polaroid
 * is larger and its title has two lines. The story is the page's card without the links. A post has 450 px for the frame's own parts as well as
 * the card, so the same parts are smaller: the headline stays on one line (24 px, and 20 px for the sentence of one stream) and the polaroids are
 * 150 px wide (spec §11).
 *
 * Every picture box is 16:9 or a little wider, in whole pixels: YouTube's hqdefault.jpg is 4:3 with its 16:9 picture between a black bar over it
 * and one under it, each an eighth of the height, and `object-cover` into such a box crops them away. A box a hair taller shows a hair of the bar.
 */
const PAGE: Sizes = {
  headline: "text-[32px]", single: "text-[32px]",
  two: {
    paper: "w-[200px] px-2.5 pt-2.5 pb-2.5", tape: "-top-2.5 left-[68px] h-5 w-16", picture: "h-[100px]", avatar: "top-1.5 left-[46px] h-[88px] w-[88px]",
    initial: "text-[42px]", caption: "text-[15px] leading-[18px]", title: "mt-0.5 text-[12px] leading-4", clamp: "line-clamp-1",
  },
  one: {
    paper: "w-[260px] px-2.5 pt-2.5 pb-3", tape: "-top-2.5 left-[98px] h-5 w-16", picture: "h-[134px]", avatar: "top-2 left-[61px] h-[118px] w-[118px]",
    initial: "text-[56px]", caption: "text-[16px] leading-[22px]", title: "mt-0.5 text-[13px] leading-[18px]", clamp: "line-clamp-2",
  },
  stars: [26, 16], starAt: ["top-[14px] right-[20px]", "top-[94px] left-5"],
  line: "h-[130px] w-[120px]", lineEnd: "right-[calc(100%-8px)]", drawing: "", between: "top-[28px] left-[44px] w-[68px] text-[14px]", top: "mt-5", rows: "mt-1.5",
};

/**
 * A page under 360 px is 280 px across at 320, where the last polaroid stands 40 px further left than at 360 and the line from the first one
 * reached 14 px past the card's left side. The page draws the line 80% as wide there, from its end at the polaroid (`scale-x-80` from the right),
 * and moves the count 8 px right with its bend. A story is 360 px wide whatever the screen, and keeps the page's line at 360.
 */
const SIZES: Record<CardMode, Sizes> = {
  page: { ...PAGE, drawing: "max-[359px]:origin-right max-[359px]:scale-x-80", between: "top-[28px] left-[44px] max-[359px]:left-[52px] w-[68px] text-[14px]" },
  story: PAGE,
  post: {
    headline: "text-[24px] whitespace-nowrap", single: "text-[20px] whitespace-nowrap",
    two: {
      paper: "w-[150px] px-2 pt-2 pb-2.5", tape: "-top-2 left-[52px] h-4 w-12", picture: "h-[72px]", avatar: "top-1 left-[35px] h-16 w-16",
      initial: "text-[30px]", caption: "text-[13px] leading-[18px]", title: "mt-0.5 text-[11px] leading-[15px]", clamp: "line-clamp-1",
    },
    one: {
      paper: "w-[180px] px-2 pt-2 pb-2.5", tape: "-top-2 left-[64px] h-4 w-12", picture: "h-[88px]", avatar: "top-1.5 left-[44px] h-[76px] w-[76px]",
      initial: "text-[36px]", caption: "text-[14px] leading-5", title: "mt-0.5 text-[12px] leading-4", clamp: "line-clamp-1",
    },
    stars: [20, 12], starAt: ["top-[8px] right-[12px]", "top-[66px] left-3"],
    line: "h-[98px] w-[90px]", lineEnd: "right-[calc(100%-6px)]", drawing: "", between: "top-[21px] left-[33px] w-[52px] text-[12px]", top: "mt-4", rows: "mt-1.5",
  },
};

/**
 * One polaroid: white paper with a strip of the palette's accent over its top edge (washi tape), the picture (StreamPicture, in a box of the
 * palette's base), the caption, which is the day and which stream it was, and the title. Its tilt is on the paper, which nothing animates. On
 * the page, and not in an image, there is the link to the stream under the title, with 12 px of room to tap after its icon (`pr-3`) and never
 * wider than the paper (`max-w-full`): the icon never shrinks (`shrink-0`), so the words and the icon run on into the padding instead.
 *
 * The title is the VTuber's own words: it breaks between any two characters like any text, kept from a last line of a character or two by
 * `text-pretty`, and a run that cannot fit its line breaks where it has to (`wrap-anywhere`). It is clamped, so it holds nothing but text, its numbers
 * held to their units by no-break spaces: the share image draws the 「…」 of a clamp only on such an element (glueUnits, Ruling R39), and the whole
 * title is in `title`.
 */
function Polaroid({ view, item, look, tilt, mode }: { view: BookendsView; item: BookendItem; look: Look; tilt: string; mode: CardMode }) {
  return (
    <figure data-testid="bookends-polaroid" className={`relative rounded-[6px] bg-white text-recap-ink ${look.paper} ${tilt}`}>
      <span aria-hidden="true" data-testid="bookends-tape" className={`pointer-events-none absolute bg-recap-accent opacity-80 -rotate-[4deg] ${look.tape}`} />
      <StreamPicture
        thumbnail={item.thumbnail}
        avatar={view.avatar}
        name={view.name}
        lazy={mode === "page"}
        testId="bookends-picture"
        className={`relative overflow-hidden rounded-[3px] bg-recap-base ${look.picture}`}
        avatarClassName={look.avatar}
        initialSize={look.initial}
      />
      <figcaption className="pt-1.5">
        <span className={`block whitespace-nowrap ${look.caption}`}>{item.caption}</span>
        <p title={item.title} className={`${look.title} ${look.clamp} text-pretty wrap-anywhere text-recap-strong`}>{glueUnits(item.title)}</p>
        {mode === "page" && item.link && (
          <div className="mt-1 flex">
            <a
              href={item.link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="-my-3 inline-flex max-w-full items-center gap-[3px] py-3 pr-3 text-[13px] leading-5 whitespace-nowrap text-recap-strong hover:text-recap-ink"
            >
              {item.link.label}
              <ExternalLink size={13} strokeWidth={2.2} className="shrink-0" aria-hidden />
            </a>
          </div>
        )}
      </figcaption>
    </figure>
  );
}

/**
 * The headline of two streams, which breaks only between its phrases: 「從 6/12」 and 「一路播到 12/8」, each whole, joined by a space, and on a line
 * of its own on the page and in the story, as the spec's 「從 11/2<br>一路播到 11/29」 has it. NoBreakUnits held the date to the character after it
 * (「6/12 一」), so at 320 px a line broke inside 「一路」 and the first seemed to end on a dash, in 28 of the 170 recaps of the release check (Task 20).
 * A phrase is `white-space: pre` for the reason NoBreakUnits' runs are: WebKit lays out a nowrap span as if it were narrower by the space inside it.
 * In a post the headline is one line, and the phrases are inline.
 */
function Phrases({ phrases, block }: { phrases: readonly string[]; block: boolean }) {
  return phrases.flatMap((phrase, index) => [index > 0 ? " " : null, <span key={index} className={`${block ? "block " : ""}whitespace-pre`}>{phrase}</span>]);
}

/**
 * The dashed line from the first polaroid to the last: a curve that starts under the first and bends round to the last's left edge, drawn in the strong
 * colour for the eye alone, with the count of the streams in between in its bend, as text that a screen reader reads. It is a child of the box of the
 * last polaroid and reaches from that box's left edge, so that it meets the polaroid whatever the width of the card. Neither takes a click.
 */
function Line({ between, sizes }: { between: string; sizes: Sizes }) {
  return (
    <div data-testid="bookends-line" className={`pointer-events-none absolute -top-1 ${sizes.lineEnd} ${sizes.line}`}>
      <svg aria-hidden="true" viewBox="0 0 120 130" className={`absolute inset-0 h-full w-full ${sizes.drawing}`}>
        <path d="M 30 6 C 10 60, 30 110, 108 110" className="fill-none stroke-recap-strong" strokeWidth={2} strokeDasharray="5 6" strokeLinecap="round" />
      </svg>
      <p data-testid="bookends-between" className={`absolute leading-[1.4] ${HEADLINE} text-recap-strong ${sizes.between}`}><NoBreakUnits text={between} /></p>
    </div>
  );
}

/**
 * The first and the last stream (spec §7.8): the headline, then the two streams as polaroids on the light paper, the first tilted one way at the
 * left and the last the other at the right and lower, joined by a dashed line that says how many streams there were between them. A card of one
 * stream has one polaroid, in the middle, and the sentence that says so for its headline.
 *
 * The tilt of a polaroid takes its corner 7 to 9 px past where it stands, so each has 8 px of room (`ml-2`, `mr-2`) between it and the edge of the
 * card: the card is in a box that clips what is outside it. Two stars stand where the mockup's do: the accent one by the headline and a gold one by
 * the line, which the light paper shows (R20). They are only for the eye and let a click through (`pointer-events-none`), as the tape and the line do:
 * they are positioned, so they paint over what is not, and the links are in the flow.
 */
export function BookendsCard({ view, mode }: { view: BookendsView; mode: CardMode }) {
  const sizes = SIZES[mode];
  const [first, last] = view.items;
  const single = last === undefined;
  const look = single ? sizes.one : sizes.two;
  return (
    <div data-testid="bookends" className="relative flex flex-col text-surface-fg">
      <h2 className={`${single ? sizes.single : sizes.headline} leading-[1.25] ${HEADLINE}`}>
        {view.phrases ? <Phrases phrases={view.phrases} block={mode !== "post"} /> : <NoBreakUnits text={view.headline} />}
      </h2>
      <Sparkle size={sizes.stars[0]} color="accent" className={`pointer-events-none absolute ${sizes.starAt[0]}`} />
      <div className={`flex ${single ? "justify-center" : "justify-start"} ${sizes.top}`}>
        <div className={single ? undefined : "ml-2"}>
          <Polaroid view={view} item={first!} look={look} tilt={single ? "-rotate-[3deg]" : "-rotate-[5deg]"} mode={mode} />
        </div>
      </div>
      {last && (
        <div className={`relative flex justify-end ${sizes.rows}`}>
          <Sparkle size={sizes.stars[1]} color="gold" className={`pointer-events-none absolute ${sizes.starAt[1]}`} />
          <div className="relative mr-2">
            {view.between !== null && <Line between={view.between} sizes={sizes} />}
            <Polaroid view={view} item={last} look={look} tilt="rotate-[4deg]" mode={mode} />
          </div>
        </div>
      )}
    </div>
  );
}
