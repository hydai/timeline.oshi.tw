import type { CSSProperties, ReactNode } from "react";
import type { ShareSize } from "@/lib/recap/config";
import { SHARE_NUMBER_FONT, SHARE_TEXT_FONT } from "@/lib/recap/share-image";
import { periodWords, type DeckCardId, type RecapContext } from "@/lib/recap/views/context";
import { summaryView, type CardView, type SummaryView } from "@/lib/recap/views/labels";
import { HEADLINE } from "./cards/headline";
import { nameTier } from "./cards/nameWidth";
import { PaletteAvatar } from "./cards/PaletteAvatar";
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
 * The cards that already are what the frame would add (Ruling R30). The cover's body is the big avatar, the name and the period, so the
 * identity row would say it twice. The summary is the collector's card (spec §7.10), a share image of its own: who it is, the
 * address and the note on the numbers, so it takes neither the identity row nor the foot.
 */
const OWN_IDENTITY: ReadonlySet<DeckCardId> = new Set<DeckCardId>(["cover", "summary"]);
const OWN_FOOT: ReadonlySet<DeckCardId> = new Set<DeckCardId>(["summary"]);

/**
 * Who it is (spec §11): the avatar, the name on two lines at most (Review Focus 1) and under it which recap this is, 「2026 年 11 月直播回顧」.
 * What the numbers cover is not here: it is in the note at the foot. The text is in the colour of the surface the frame is painted on. The
 * avatar is the cards' (PaletteAvatar): where the panel could not fetch the picture, its initial is in the palette's colours, as in the card
 * under it, and not the site's brand gradient.
 *
 * The name takes the line breaking of a headline (HEADLINE: between words, balanced, and anywhere only for a run that cannot fit a line),
 * and is cut off after two lines. A clamp holds nothing but text, so that snapdom draws its 「…」 (Ruling R39), and the numbers of the
 * name are held to their units by no-break spaces in the text itself (glueUnits).
 */
function Identity({ summary, title }: { summary: SummaryView; title: string }) {
  return (
    <div data-testid="share-identity" className="flex items-center gap-2.5 text-surface-fg">
      <PaletteAvatar src={summary.avatar} name={summary.name} lazy={false} className="h-[32px] w-[32px] flex-none rounded-full" initialSize="text-[13px]" />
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

/**
 * The summary's landscape image (spec §11): the collector's card as a picture of 400 x 210, on its light paper. On the left, the avatar in a circle
 * of 96 px, the name and the title of the period, in the palette's base (a period with no title has no line for it, and nothing in its place). A
 * year whose archetype has the karaoke flavour has the card's 歌回系 sticker as well, at 11 px and tilted as on the card, over the avatar's
 * bottom-right: the column is its containing block, and the avatar is the column's first 96 px.
 * On the right, the period, 「2026 年 11 月」, the hours at 44 px with 「小時」, the other two numbers on one line, 「18 場直播 · 最長 8.0 小時」, and the
 * address and the note on the numbers. The period is the cover's period line scaled down, 13 px for 16, on one line and with its numbers held to their
 * units, and heads the column: the picture names its month. It is drawn from the stats of the summary view, so it says what the card says; the link
 * preview (OgImages.tsx) is another picture, and keeps landscapePills and landscapeHeadline for itself.
 *
 * It is drawn in the tokens of the surface it lies on (`text-surface-fg`) and the roles of the palette, as the card is (R17), and not in the
 * night's colours that it had; the hours are the strong colour of the palette in the font of the numbers, and no longer a gradient clipped to
 * the text, which snapdom cannot draw. Nothing is bold and nothing has a shadow or a ring (R40). The type is the card's scaled down for a
 * picture of this size, nothing under 10 px (R22).
 *
 * The name is two lines at most and never cut up to the longest that is published (R19): it breaks as a headline does (HEADLINE, R25) in the 124 px
 * of the column, and only a name beyond that is cut to two lines, with the 「…」 of a clamp on an element that holds nothing but text (R39). The
 * whole of it is in `title`. The title does not wrap: the longest of all, a year's 「黃金時段 × 穩定」, is 107 px at 12 px with its 20 px of padding,
 * and a month's longest, 「2,000 小時紀念」, 88 (measured in Chromium).
 */
function Landscape({ summary }: { summary: SummaryView }) {
  const [hours, sessions, longest] = summary.stats;
  const more = [sessions && `${sessions.value} ${sessions.label}`, longest && `最長 ${longest.value} 小時`].filter(Boolean).join(" · ");
  const tier = nameTier(summary.name);
  const sticker = summary.title?.sticker;
  return (
    <div data-testid="share-landscape" className="relative flex h-full items-center gap-4 px-3.5 py-3.5 text-surface-fg">
      <div data-testid="landscape-identity" className="relative flex w-[124px] flex-none flex-col items-center gap-1.5 text-center">
        <PaletteAvatar
          src={summary.avatar}
          name={summary.name}
          lazy={false}
          className="h-[96px] w-[96px] flex-none rounded-full [&_img]:object-[50%_40%]"
          initialSize="text-[40px]"
        />
        <p
          data-testid="landscape-name"
          title={summary.name}
          className={`w-full min-w-0 text-[14px] leading-[1.25] ${HEADLINE}${tier === "beyond" ? " line-clamp-2" : ""}`}
        >
          {glueUnits(summary.name)}
        </p>
        {summary.title !== null && (
          <p
            data-testid="landscape-title"
            className="max-w-full rounded-full bg-recap-base px-2.5 py-0.5 text-[12px] leading-[1.3] whitespace-nowrap text-recap-on-base"
          >
            {summary.title.name}
          </p>
        )}
        {sticker !== undefined && (
          <p
            data-testid="landscape-sticker"
            className="absolute top-[70px] right-0 rotate-[6deg] rounded-full bg-[#FDE68A] px-2 py-0.5 text-[11px] leading-[1.3] whitespace-nowrap text-recap-ink"
          >
            {sticker}
          </p>
        )}
      </div>
      <div data-testid="landscape-numbers" className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p data-testid="landscape-period" className="recap-num-label text-[13px] leading-[1.3] tracking-[0.04em] whitespace-nowrap text-recap-strong">
          <NoBreakUnits text={summary.period} />
        </p>
        <p data-testid="landscape-hours" className="flex items-baseline gap-1">
          <span className="recap-num text-[44px] leading-none text-recap-strong">{hours?.value}</span>
          <span className="text-[16px] leading-none whitespace-nowrap">{hours?.label}</span>
        </p>
        <p data-testid="landscape-more" className="text-[13px] leading-[1.4] text-balance">
          <NoBreakUnits text={more} />
        </p>
        <p data-testid="landscape-url" className="mt-1 text-[10px] leading-[1.3] [overflow-wrap:anywhere]">{summary.url}</p>
        <p data-testid="landscape-note" className="text-[10px] leading-[1.3] text-balance break-keep">
          <NoBreakUnits text={summary.note} />
        </p>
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
