import type { CSSProperties, ReactNode } from "react";
import ChannelAvatar from "@/app/components/ChannelAvatar";
import type { ShareSize } from "@/lib/recap/config";
import { landscapeHeadline, landscapeHeadlineFits, landscapeHeadlineSize } from "@/lib/recap/landscape";
import { landscapePills } from "@/lib/recap/share";
import { SHARE_NUMBER_FONT, SHARE_TEXT_FONT } from "@/lib/recap/share-image";
import type { CardId } from "@/lib/recap/types";
import { periodWords, type RecapContext } from "@/lib/recap/views/context";
import { summaryView, type SummaryView } from "@/lib/recap/views/labels";
import { PANEL } from "./cards/panel";
import NightBackground from "./NightBackground";
import { NoBreakUnits } from "./NoBreakUnits";
import { RingedAvatar } from "./RingedAvatar";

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
 * The fonts, and the spacing in pixels. The text is set in the Huninn subset that the share image loads, and the frame hands the text
 * font and the number font to what reads them (`.recap-num`), as the page's `.recap-type` hands over the next/font families.
 * Tailwind's spacing is in rem, which is the browser's text size, and a frame is a picture of fixed size: a reader whose browser sets
 * the text larger would otherwise get an image whose gaps have grown and whose body no longer fits. 4px is what a spacing unit comes
 * to at the default.
 */
const CONTENT_STYLE = {
  fontFamily: SHARE_TEXT_FONT,
  "--recap-text-font": SHARE_TEXT_FONT,
  "--recap-number-font": SHARE_NUMBER_FONT,
  "--spacing": "4px",
} as CSSProperties;

/**
 * The cards that already are what the frame would add (Ruling R30). The cover's body is the big avatar, the name and what the numbers
 * cover, so the identity row would say it twice. The summary is a share image of its own (UI §6.14): who it is, the address and the
 * note on the numbers, so it takes neither the identity row nor the foot, and keeps the header.
 */
const OWN_IDENTITY: ReadonlySet<CardId> = new Set<CardId>(["cover", "summary"]);
const OWN_FOOT: ReadonlySet<CardId> = new Set<CardId>(["summary"]);

/** The header (UI §7.3): the site's name in the gradient on the left, and which recap this is on the right. */
function Header({ title }: { title: string }) {
  return (
    <div data-testid="share-header" className="flex items-baseline justify-between gap-3">
      <span className="recap-gradient-text text-[12px] leading-[1.25] font-bold">timeline.oshi.tw</span>
      <span className="text-[11px] leading-[1.25] whitespace-nowrap text-[#CBD5E1]">{title}</span>
    </div>
  );
}

/** Who it is (UI §7.3): the avatar, the name on two lines at most (Review Focus 1) and what the numbers cover. */
function Identity({ summary }: { summary: SummaryView }) {
  return (
    <div data-testid="share-identity" className="flex items-center gap-2.5">
      <RingedAvatar src={summary.avatar} name={summary.name} size={40} ring={2} lazy={false} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="line-clamp-2 text-[14px] leading-[1.25] font-bold text-balance text-[#F8FAFC]">{summary.name}</p>
        <p className="text-[10.5px] leading-[1.3] text-balance text-[#CBD5E1]">
          <NoBreakUnits text={summary.coverage} />
        </p>
      </div>
    </div>
  );
}

/** The foot (UI §7.3): the address of the recap, and the note that the numbers are not the platforms' own. It is the summary's own wording. */
function Foot({ summary }: { summary: SummaryView }) {
  return (
    <div data-testid="share-footer" className="flex flex-col gap-0.5">
      <p className="text-[10.5px] leading-[1.3] font-bold text-[#E2E8F0] [overflow-wrap:anywhere]">{summary.url}</p>
      <p className="text-[10px] leading-[1.3] text-balance text-[#A5B4CB]">{summary.footnote}</p>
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
 */
function Landscape({ summary }: { summary: SummaryView }) {
  return (
    <div data-testid="share-landscape" style={CONTENT_STYLE} className="relative flex h-full flex-col px-3.5 pt-3.5 pb-3.5">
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
 * The frame every share image shares (UI §7.3): the night with its stars, a header, who it is, the card, and the address with the
 * note on the numbers. A story is 360 x 640 CSS px and a post 360 x 450, with 20 px at the sides, which is 320 px for the card; the
 * landscape is 400 x 210 and draws the summary itself, whatever `card` is, and takes no body.
 *
 * The card's body sits in the middle of what the rest leaves, so a body that is shorter than that has the space above and below it.
 * The frame holds nothing to press: the cards in story and post mode are plain pictures, and so is this.
 */
export function ShareFrame({ ctx, size, card, children }: { ctx: RecapContext; size: ShareSize; card: CardId; children?: ReactNode }) {
  const summary = summaryView(ctx);
  return (
    <NightBackground className={`relative overflow-hidden ${FRAME_SIZE[size]}`}>
      {size === "landscape" ? (
        <Landscape summary={summary} />
      ) : (
        <div data-testid="share-content" style={CONTENT_STYLE} className="relative flex h-full flex-col gap-2 px-5 pt-3.5 pb-3">
          <Header title={periodWords(ctx.doc.period).title} />
          {!OWN_IDENTITY.has(card) && <Identity summary={summary} />}
          <div data-testid="share-body" className="flex min-h-0 flex-1 flex-col justify-center">
            {children}
          </div>
          {!OWN_FOOT.has(card) && <Foot summary={summary} />}
        </div>
      )}
    </NightBackground>
  );
}
