import { ChevronDown } from "lucide-react";
import type { CoverView } from "@/lib/recap/views/basics";
import { glueUnits, NoBreakUnits } from "../NoBreakUnits";
import { Sparkle } from "../Sparkle";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { HOLOGRAPHIC_FRAME } from "./holographic";
import { nameTier } from "./nameWidth";
import { PaletteAvatar } from "./PaletteAvatar";

/**
 * The width of the photo card, which is 232 px in the mockup. A story keeps that. A post has 450 px of height and not 640, so its card is
 * smaller (spec §11). The page's shrinks with the height of the screen, so that the note, the links and the hint that it adds still fit
 * between the bars on a screen as short as 640 px: the photo card is as tall as its width says (the picture is 214 : 252, and the face row
 * under it has the name), and the rest of the card takes 452 px of the screen's height with the bars and the paddings of the deck. That
 * leaves 24 px over for a name that shares its line with the number, and 10 px for one that has the number under it, a line of 14 px
 * (measured in Chromium 151 at 360 x 640, 375 x 667 and 390 x 660: 24.5 and 10.2). That is with a note of one line: a note of two asks for
 * the second line's room (NOTE_LINE). A frame is a picture of fixed size, so its width is a fixed one (an image holds no unit of the viewport).
 *
 * A name that takes a second line (`long`, see NAME_SIZE) asks for 16 px more of the screen's height on the page: its second line, at the
 * smaller size, is 17.5 px, with the number under it, and that leaves 14 px over (measured with names of the longest published shape).
 * In a post it asks for a card of 160 px, which leaves 15 px over under two lines and the number; a card of 176 px is 19 px taller than
 * that, and the post would not hold it. A story has 100 px over under the longest name, and keeps its card for every one.
 */
const PHOTO_WIDTH: Record<CardMode, Record<"full" | "long", string>> = {
  page: { full: "min-w-[150px] max-w-[232px]", long: "min-w-[150px] max-w-[232px]" },
  story: { full: "w-[232px]", long: "w-[232px]" },
  post: { full: "w-[176px]", long: "w-[160px]" },
};

/**
 * What the rest of the page's cover takes of the screen's height, in px: the bars and the paddings of the deck, the face row under the picture,
 * the title, a note of one line, the links and the hint. The photo card is given what is left. A name that takes a second line asks for 16 px
 * more, and so does a note that takes a second line, for NOTE_LINE.
 */
const RESERVED_HEIGHT: Record<"full" | "long", number> = { full: 452, long: 452 + 16 };

/**
 * A line of the page's note: 12 px at a leading of 1.5. A partial year's note says where its numbers stop, and takes a second line
 * (CoverView.noteLines). Its 18 px are more than the 10 px over that a cover has with the number under the name: on the data counted to
 * 2026-11-30, such covers ran 8 px past their card at 360 x 640 (measured in Chromium and WebKit) until the second line asked for its room.
 */
const NOTE_LINE = 18;

/** How much taller the picture is than it is wide, 252 : 214 in the mockup, as the number that turns a height into a width: 1.1776. */
const PICTURE_RATIO = 1.1776;

/** How much wider the photo card is than its picture: the frame's 9 px at each side (`p-[9px]` below). */
const FRAME_WIDTH = 18;

/**
 * The width of the page's photo card as a CSS length: as wide as the picture can be for the height that the screen leaves it, and the frame
 * round it. It is set inline: Tailwind reads a class from the source as it is spelled, and builds none from a template. The card is held to
 * 150 px at the least and to the mockup's 232 at the most by the classes of PHOTO_WIDTH.
 */
const pageWidth = (fit: "full" | "long", noteLines: CoverView["noteLines"]): string =>
  `calc((100dvh - ${RESERVED_HEIGHT[fit] + (noteLines - 1) * NOTE_LINE}px) / ${PICTURE_RATIO} + ${FRAME_WIDTH}px)`;

/**
 * The size of the VTuber's name, by its width (nameTier). The page sets it in the browser's own text size, like the rest of its type, at
 * 1.125 rem for a name of up to seven full-width characters, which is 126 px of the 153 that a line of the photo card has at 360 x 640. A
 * wider name, up to the longest that is published (22 characters of CJK and Latin, 14.4 wide), takes the card's whole width at 0.875 rem, in
 * two lines. A share image is a picture of fixed size, and must not grow with the reader's text size, so its sizes are fixed ones.
 * A story has the room for a second line at the size of the mockup, and keeps it; a post's 16 px goes to 14 px.
 */
const NAME_SIZE: Record<CardMode, Record<"full" | "long", string>> = {
  page: { full: "text-lg", long: "text-sm" },
  story: { full: "text-[18px]", long: "text-[18px]" },
  post: { full: "text-[16px]", long: "text-[14px]" },
};

/**
 * What the title says, 「直播回顧」, in each mode. It is the cover's headline, and a headline is 30 to 40 px (spec §12). The mockup draws it at
 * about 45 px, and where the spec's sizes and a mockup's differ the spec's win. The page and the story take the top of the range; a post
 * has less room, and keeps both of the title's lines at 34 px.
 */
const TITLE_SIZE: Record<CardMode, string> = {
  page: "text-[40px]",
  story: "text-[40px]",
  post: "text-[34px]",
};

/** The room between the photo card and the title: the card is tilted, and its corners swing out of its box. */
const PHOTO_GAP: Record<CardMode, string> = {
  page: "mb-7",
  story: "mb-7",
  post: "mb-6",
};

/**
 * The cover (spec §7.2): the avatar as a photo card, tilted, in a holographic frame with a plate of the VTuber's own colour behind it, and
 * the name and the number of the recap under the picture, like a collectible's. Under it the period over 「直播回顧」. The page adds what the
 * numbers cover, the note, the links into the channel's other recaps and the hint to swipe; the story and the post (UI §7.4) are the photo
 * card and the period, with the photo card smaller in a post, and nothing to press. The images that are shared carry no explanatory text
 * (hydai, 2026-12-11), so the coverage is not drawn in them: the frame's foot has it, in the note under the address.
 *
 * The two lines of the title are two blocks, so that a line is never broken in the middle of 「直播回顧」, and the numbers of the period
 * are held to their units (NoBreakUnits). The name is never cut up to the longest that is published: it is set by its width
 * (nameTier) in the size and with the room that the tier gives it, and takes the whole width of the photo card when it is too wide to
 * share a line with the number, which then has a line of its own at the right. Only a name beyond that, which no channel has today, is
 * cut to two lines, with the whole of it in `title`. It breaks as a headline does (HEADLINE): only at its own spaces, balanced, so that no
 * line splits one of its runs, which is what a name of the shape 「汐月ルナル / Shiotsu Runaru」 needs. The price is a run with no space
 * that is wider than its line: it is cut where the line ends (`wrap-anywhere`), and that can leave a character or two alone under it.
 * The colours are the palette's roles (spec §6), which a share frame, painted on the same paper, reads the same way.
 */
export function CoverCard({ view, mode }: { view: CoverView; mode: CardMode }) {
  const page = mode === "page";
  const tier = nameTier(view.name);
  const fit = tier === "full" ? "full" : "long";
  const photoStyle = page ? { width: pageWidth(fit, view.noteLines) } : undefined;
  return (
    <div data-testid="cover" className="flex w-full flex-col items-center text-center">
      <div className={`relative ${PHOTO_GAP[mode]}`}>
        <div data-testid="cover-photo" className={`relative -rotate-4 ${PHOTO_WIDTH[mode][fit]}`} style={photoStyle}>
          <span data-testid="cover-plate" aria-hidden="true" className="absolute inset-[9px_-9px_-9px_9px] rounded-[20px] bg-recap-base" />
          <div data-testid="cover-frame" className={`relative rounded-[20px] p-[9px] ${HOLOGRAPHIC_FRAME}`}>
            <PaletteAvatar src={view.avatar} name={view.name} lazy={page} className="aspect-[214/252] rounded-[13px]" initialSize="text-[72px]" />
            <div className="flex flex-wrap items-baseline gap-x-2 px-1 pt-2 pb-px text-left">
              <p
                title={view.name}
                className={`min-w-0 ${NAME_SIZE[mode][fit]} leading-[1.25] ${HEADLINE} text-recap-ink${tier === "beyond" ? " line-clamp-2" : ""}`}
              >
                {glueUnits(view.name)}
              </p>
              <p className="recap-num-label ml-auto text-[11px] leading-[1.3] tracking-[0.08em] whitespace-nowrap text-recap-strong">{view.no}</p>
            </div>
          </div>
        </div>
        <Sparkle size={30} color="accent" className="absolute top-[12px] left-[-35px]" />
        <Sparkle size={22} color="gold" className="absolute right-[-39px] bottom-0" />
      </div>
      <h2 aria-label={view.headline} className="flex flex-col items-center gap-0.5">
        <span className="recap-num-label block text-[16px] leading-[1.3] tracking-[0.04em] text-balance text-recap-strong">
          <NoBreakUnits text={view.period[0]} />
        </span>
        <span className={`block ${TITLE_SIZE[mode]} leading-[1.1] text-balance text-recap-ink`}>{view.period[1]}</span>
      </h2>
      {page && (
        <>
          <p className="mt-3 max-w-full rounded-full border-[1.5px] border-recap-line bg-white px-3.5 py-1.5 text-[13px] leading-[1.4] whitespace-nowrap text-recap-strong">
            {view.coverage}
          </p>
          <p className="mt-3 max-w-[300px] text-[12px] leading-[1.5] text-balance text-recap-strong">
            <NoBreakUnits text={view.note} />
          </p>
        </>
      )}
      {page && view.linksHeading !== null && (
        <nav aria-label={view.linksHeading} className="mt-4 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-3 text-[13px]">
          <span aria-hidden="true" className="text-recap-strong">{view.linksHeading}</span>
          {view.links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="-my-3 px-1.5 py-3 whitespace-nowrap text-recap-strong underline decoration-recap-line decoration-2 underline-offset-4 hover:text-recap-ink"
            >
              {link.label}
            </a>
          ))}
        </nav>
      )}
      {page && (
        <p className="mt-3 inline-flex items-center gap-1 text-[13px] text-balance text-recap-strong">
          {view.hint}
          <ChevronDown size={16} strokeWidth={2} aria-hidden />
        </p>
      )}
    </div>
  );
}
