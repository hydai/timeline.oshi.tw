import type { CSSProperties, ReactNode } from "react";
import ChannelAvatar from "@/app/components/ChannelAvatar";
import type { ShareSize } from "@/lib/recap/config";
import { landscapeHeadline, landscapeHeadlineFits, landscapeHeadlineSize } from "@/lib/recap/landscape";
import { landscapePills } from "@/lib/recap/share";
import { SHARE_NUMBER_FONT, SHARE_TEXT_FONT } from "@/lib/recap/share-image";
import { periodWords, type DeckCardId, type RecapContext } from "@/lib/recap/views/context";
import { summaryView, type CardView, type SummaryView } from "@/lib/recap/views/labels";
import { HEADLINE } from "./cards/headline";
import { PANEL } from "./cards/panel";
import { glueUnits, NoBreakUnits } from "./NoBreakUnits";
import { Paper } from "./Paper";
import { surfaceOf } from "./surfaces";

/**
 * A frame is laid out at a third of its image and exported at 3x (plan decision 2): 1080 x 1920, 1080 x 1350 and 1200 x 630. At that
 * scale the smallest type of a frame, 10 px, is 30 px of the image, over UI §7.3's floor of 28.
 */
const FRAME_SIZE: Record<ShareSize, string> = {
  story: "h-[640px] w-[360px]",
  post: "h-[450px] w-[360px]",
  landscape: "h-[210px] w-[400px]",
};

/**
 * The fonts, and the spacing in pixels, which the frame's root carries so that all it draws has them. The text is set in the Huninn
 * subset that the share image loads, and the frame hands the text font and the number font to what reads them (`.recap-num`), as the
 * page's `.recap-type` hands over the next/font families. Huninn has one face, 400, and the fonts rule is never bold (spec §12), so the
 * frame asks the browser to make no bold or italic of its own either (Ruling R5): the image does not depend on the page it is drawn in
 * to say so, and the headings of the card in it are held to 400 by a rule of their own (`.recap-share-frame`, globals.css).
 * Tailwind's spacing is in rem, which is the browser's text size, and a frame is a picture of fixed size: a reader whose browser sets
 * the text larger would otherwise get an image whose gaps have grown and whose body no longer fits. 4px is what a spacing unit comes
 * to at the default.
 */
const CONTENT_STYLE = {
  fontFamily: SHARE_TEXT_FONT,
  fontSynthesis: "none",
  "--recap-text-font": SHARE_TEXT_FONT,
  "--recap-number-font": SHARE_NUMBER_FONT,
  "--spacing": "4px",
} as CSSProperties;

/**
 * The cards that already are what the frame would add (Ruling R30). The cover's body is the big avatar, the name and what the numbers
 * cover, so the identity row would say it twice. The summary is a share image of its own (UI §6.14): who it is, the address and the
 * note on the numbers, so it takes neither the identity row nor the foot.
 */
const OWN_IDENTITY: ReadonlySet<DeckCardId> = new Set<DeckCardId>(["cover", "summary"]);
const OWN_FOOT: ReadonlySet<DeckCardId> = new Set<DeckCardId>(["summary"]);

/**
 * Who it is (spec §11): the avatar, the name on two lines at most (Review Focus 1) and under it which recap this is, 「2026 年 11 月直播回顧」.
 * What the numbers cover is not here: it is in the note at the foot. The text is in the colour of the surface the frame is painted on.
 *
 * The name takes the line breaking of a headline (HEADLINE: between words, balanced, and anywhere only for a run that cannot fit a line),
 * and is cut off after two lines. A clamp holds nothing but text, so that snapdom draws its 「…」 (Ruling R39), and the numbers of the
 * name are held to their units by no-break spaces in the text itself (glueUnits).
 */
function Identity({ summary, title }: { summary: SummaryView; title: string }) {
  return (
    <div data-testid="share-identity" className="flex items-center gap-2.5 text-surface-fg">
      <ChannelAvatar src={summary.avatar} name={summary.name} size={32} lazy={false} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className={`line-clamp-2 text-[14px] leading-[1.25] ${HEADLINE}`}>{glueUnits(summary.name)}</p>
        <p className="text-[10.5px] leading-[1.3] text-balance break-keep">
          <NoBreakUnits text={title} />
        </p>
      </div>
    </div>
  );
}

/**
 * The foot (spec §11): the address of the recap, and the note on the numbers, which says that they are not the platforms' own, where
 * they stop and what they cover (SummaryView.note). Both are in the colour of the surface. The address may be a run with no break in
 * it, and breaks anywhere it has to; the note breaks only between its words, balanced.
 */
function Foot({ summary }: { summary: SummaryView }) {
  return (
    <div data-testid="share-footer" className="flex flex-col gap-0.5 text-surface-fg">
      <p className="text-[10.5px] leading-[1.3] [overflow-wrap:anywhere]">{summary.url}</p>
      <p className="text-[10px] leading-[1.3] text-balance break-keep">
        <NoBreakUnits text={summary.note} />
      </p>
    </div>
  );
}

const LANDSCAPE_HEADLINE = { 22: "text-[22px]", 18: "text-[18px]", 14: "text-[14px]" } as const;

/**
 * The summary's landscape image (UI §7.3, §8): the avatar on the left, and on the right the name and period, what the numbers
 * cover, the hours and the pills, with the address and the note under both. It is the design of the link preview (OgImages.tsx), and
 * the pills are the same words (landscapePills). Its avatar has no ring, as the preview's has none (Ruling R40: a ring drawn as a
 * box-shadow makes WebKit draw the whole image at low resolution, and the preview, which is the design, has none to draw).
 *
 * The headline, the name and then the period, is one block that is cut off after two lines, in the size the link preview sets it in
 * (`landscapeHeadlineSize`: 22 px for a line, 18 for two, 14 for the longest names). The period is one piece, as the summary card
 * keeps it. A name that went to two lines of its own, with the period on a third, used to push the address out of the frame.
 *
 * The block is one piece of text and holds no element (Ruling R39): snapdom draws the 「…」 of a clamp only on an element with
 * nothing inside it but text. So the period is kept whole by no-break spaces in place of a nowrap span around it, and a number in
 * the name is held to its unit by one (landscapeHeadline, which the link preview writes its headline with as well).
 *
 * Where this image and the link preview differed at the same scale, it follows the link preview (Ruling R42): 14 px of room at the
 * bottom as at the other three sides, the address in the regular weight and the secondary colour, the hours with no tracking, and the
 * lines of Chinese and Japanese at the height that satori gives them when it is given none, 1.45 of their size (the address, which is
 * Latin letters alone, has 1.3). The lines of the headline are balanced when it goes in two lines, as the preview's are, and not when
 * it is cut off (landscapeHeadlineFits). The column then has 159 px between the top and the address, the coverage, the hours and two
 * rows of pills take 120 of them, and the headline has 39: two lines at 18 px are 41, which the centred column spills over by less
 * than a pixel on each side, into the room the frame has there, and two lines at 14 px are 32.
 *
 * It is drawn as it was until the collector's card is (Task 12), and in the night's own colours: the summary is on the night until then
 * (surfaceOf), and the frame paints that surface under it.
 */
function Landscape({ summary }: { summary: SummaryView }) {
  return (
    <div data-testid="share-landscape" className="relative flex h-full flex-col px-3.5 pt-3.5 pb-3.5">
      <div className="flex flex-1 items-center gap-4">
        <ChannelAvatar src={summary.avatar} name={summary.name} size={112} lazy={false} />
        <div className="flex min-w-0 flex-1 flex-col">
          <h2
            aria-label={summary.headline}
            className={`line-clamp-2 ${LANDSCAPE_HEADLINE[landscapeHeadlineSize(summary.headline)]} leading-[1.15] font-black ${landscapeHeadlineFits(summary.headline) ? "text-balance" : ""} text-[#F8FAFC]`}
          >
            {landscapeHeadline(summary)}
          </h2>
          <p className="mt-[3px] text-[11px] leading-[1.45] text-balance text-[#CBD5E1]">
            <NoBreakUnits text={summary.coverage} />
          </p>
          <p data-testid="landscape-hours" className="mt-1.5 flex items-baseline gap-1">
            <span className="recap-gradient-text text-[40px] leading-none font-black">{summary.hours}</span>
            <span className="text-[16px] leading-none font-bold whitespace-nowrap text-[#F8FAFC]">小時</span>
          </p>
          <div className="mt-1.5 flex flex-wrap gap-[5px]">
            {landscapePills(summary).map((pill) => (
              <span
                key={pill}
                data-testid="landscape-pill"
                className={`rounded-[28px] ${PANEL} px-[9px] py-[2px] text-[11px] leading-[1.45] font-bold whitespace-nowrap text-[#E2E8F0]`}
              >
                {pill}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap justify-between gap-x-2 text-[10px]">
        <p className="leading-[1.3] text-[#CBD5E1] [overflow-wrap:anywhere]">{summary.url}</p>
        <p className="leading-[1.45] text-[#A5B4CB]">{summary.footnote}</p>
      </div>
    </div>
  );
}

/**
 * The frame every share image shares (spec §11): the card itself, on the surface that the card lies on, with who it is on top, and the
 * address with the note on the numbers at the foot. There is no header and no night of its own: the paper is the card's, which is the
 * night while the card is not redrawn (surfaceOf), and the dots that the surface paints are all the texture it has. A story is 360 x 640 CSS px
 * and a post 360 x 450, with 20 px at the sides, which is 320 px for the card; the landscape is 400 x 210 and draws the summary itself,
 * whatever `view` is, and takes no body.
 *
 * The root is the paper, and carries the fonts, the spacing and the class that holds the card's headings to the weight of the page
 * (CONTENT_STYLE, `.recap-share-frame`). The card's body sits in the middle of what the rest leaves, so a body that is shorter than that
 * has the space above and below it. The frame holds nothing to press: the cards in story and post mode are plain pictures, and so is this.
 */
export function ShareFrame({ ctx, size, view, children }: { ctx: RecapContext; size: ShareSize; view: CardView; children?: ReactNode }) {
  const summary = summaryView(ctx);
  return (
    <Paper
      surface={surfaceOf(view)}
      style={CONTENT_STYLE}
      className={`recap-share-frame recap-share-${size} relative overflow-hidden ${FRAME_SIZE[size]}`}
    >
      {size === "landscape" ? (
        <Landscape summary={summary} />
      ) : (
        <div data-testid="share-content" className="relative flex h-full flex-col gap-2 px-5 pt-3.5 pb-3">
          {!OWN_IDENTITY.has(view.id) && <Identity summary={summary} title={periodWords(ctx.doc.period).title} />}
          <div data-testid="share-body" className="flex min-h-0 flex-1 flex-col justify-center">
            {children}
          </div>
          {!OWN_FOOT.has(view.id) && <Foot summary={summary} />}
        </div>
      )}
    </Paper>
  );
}
