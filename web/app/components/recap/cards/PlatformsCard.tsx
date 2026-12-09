import type { PlatformSegment, PlatformsView } from "@/lib/recap/views/content";
import { NoBreakUnits } from "../NoBreakUnits";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { PANEL } from "./panel";

interface Sizes {
  gap: string;
  headline: string;
  panel: string;
  /** The bar, as a height class: the post's is shorter. */
  bar: string;
}

/**
 * The page is RecapPlatforms of the design (the headline 30 px, the bar 28 px). The story's headline is 32 px.
 *
 * The post's is 21 px, sized (Ruling R37) so that its common wording is one line in the 312 px body of the image. A share of two
 * characters, 「一成」 to 「九成」, is one line at that size with any of the 368 starts the view can write: 「這一年，四成的時間在 Twitch」
 * is 285 px, 「10 月起，四成的時間在 Twitch」 292, and the widest, 「10/20 起，四成的時間在 Twitch」, 306. It is the largest whole size
 * that does it: at 22 px, 48 of the starts take two lines, and at 24 px, which the post had, every one does. A share of four
 * characters, 「不到一成」 or 「幾乎全部」, is 318 to 348 px at 21 px and cannot take a line: it wraps under HEADLINE, balanced, after
 * the comma, so that the start is a line of its own and no line is a character or two. It is never held to one line with nowrap,
 * which would run it out of the image, and never cut. (Measured in Chromium 151.)
 */
const SIZES: Record<CardMode, Sizes> = {
  page: { gap: "gap-3.5", headline: "text-[30px]", panel: "p-4", bar: "h-7" },
  story: { gap: "gap-3", headline: "text-[32px]", panel: "p-4", bar: "h-7" },
  post: { gap: "gap-2.5", headline: "text-[21px]", panel: "p-3.5", bar: "h-5" },
};

/** The fill of a platform's segment (UI §11.2). The time on both is a stripe of the two, which has no class and is drawn as a style. */
const FILL = { youtube: "bg-[#EC4899]", twitch: "bg-[#3B82F6]" } as const;

/** 45° stripes of YouTube's color and Twitch's, 6 px each (UI §6.9): the time that both were live. */
const STRIPE = "repeating-linear-gradient(45deg, #EC4899 0 6px, #3B82F6 6px 12px)";

/** A segment is round at the ends of the bar, 8 px, and almost square where it meets the next one. */
function corners(index: number, count: number): string {
  if (count === 1) return "rounded-[8px]";
  if (index === 0) return "rounded-l-[8px] rounded-r-[2px]";
  if (index === count - 1) return "rounded-r-[8px] rounded-l-[2px]";
  return "rounded-[2px]";
}

/** What a swatch is filled with: a platform's color, or the stripe. */
function Swatch({ kind }: { kind: PlatformSegment["kind"] }) {
  return (
    <span
      aria-hidden="true"
      style={kind === "both" ? { background: STRIPE } : undefined}
      className={`h-2.5 w-2.5 flex-none rounded-[3px] ${kind === "both" ? "" : FILL[kind]}`}
    />
  );
}

/**
 * The two platforms side by side (UI §6.9): the headline says how much of the time was on Twitch, a bar splits that time between
 * YouTube, Twitch and, when it is 1% or more, the time on both, and a legend says in words what each part is, so that nothing is
 * told by its color alone. The percents over the bar are each platform's share of the time, the time on both counted for each, which
 * is what the headline counts for Twitch, so they can add up to more than 100.
 *
 * On the page a table for a screen reader has the same numbers, and the line under the headline says the stretch that was compared.
 * The story (UI §7.4) is the headline, the bar, the legend and the note about the whole year, and the post is the headline, the bar and
 * the legend, with a shorter bar. The stripe's own line stays in the legend of both: an image has no other place to say what it is.
 */
export function PlatformsCard({ view, mode }: { view: PlatformsView; mode: CardMode }) {
  const page = mode === "page";
  const sizes = SIZES[mode];
  const segments = view.segments.filter((segment) => segment.percent > 0);
  const [youtubeRow, twitchRow] = view.table;
  return (
    <div className={`flex flex-col ${sizes.gap}`}>
      <p className="text-[13px] font-bold tracking-[0.06em] text-balance text-[#A5B4CB]">{view.label}</p>
      <h2 className={`${sizes.headline} leading-[1.25] font-black ${HEADLINE} text-[#F8FAFC]`}>
        <NoBreakUnits text={view.headline} />
      </h2>
      {page && (
        <p className="text-[15px] leading-[1.6] text-balance text-[#CBD5E1]">
          <NoBreakUnits text={view.sub} />
        </p>
      )}
      <figure className={`m-0 flex flex-col gap-2 rounded-[24px] ${PANEL} ${sizes.panel}`}>
        <div aria-hidden="true" className="flex flex-col gap-2">
          <div className="flex justify-between gap-3 text-[13px] font-bold text-[#F8FAFC]">
            <span>{youtubeRow?.platform} {youtubeRow?.share}</span>
            <span>{twitchRow?.platform} {twitchRow?.share}</span>
          </div>
          <div data-testid="platform-bar" className={`flex gap-0.5 ${sizes.bar}`}>
            {segments.map((segment, index) => (
              <span
                key={segment.kind}
                data-testid="platform-segment"
                data-kind={segment.kind}
                style={{ flexGrow: segment.percent, ...(segment.kind === "both" ? { background: STRIPE } : undefined) }}
                className={`min-w-0 basis-0 ${segment.kind === "both" ? "" : FILL[segment.kind]} ${corners(index, segments.length)}`}
              />
            ))}
          </div>
        </div>
        <ul data-testid="platform-legend" className="mt-1 flex flex-col gap-1.5">
          {view.legend.map((row, index) => (
            <li key={row} className="flex items-center gap-2 text-[13px] leading-[1.4] font-semibold text-[#E2E8F0]">
              <Swatch kind={index === 0 ? "youtube" : "twitch"} />
              <span className="min-w-0 text-balance">
                <NoBreakUnits text={row} />
              </span>
            </li>
          ))}
          {view.bothNote !== null && (
            <li className="flex items-center gap-2 text-[12px] leading-[1.4] text-[#CBD5E1]">
              <Swatch kind="both" />
              <span className="min-w-0 text-balance">{view.bothNote}</span>
            </li>
          )}
        </ul>
        {page && (
          <table className="sr-only">
            <caption>兩個平台各播了多少</caption>
            <thead>
              <tr>
                <th scope="col">平台</th>
                <th scope="col">場數</th>
                <th scope="col">播了多久</th>
                <th scope="col">佔比</th>
              </tr>
            </thead>
            <tbody>
              {view.table.map((row) => (
                <tr key={row.platform}>
                  <th scope="row">{row.platform}</th>
                  <td>{row.sessions}</td>
                  <td>{row.hours}</td>
                  <td>{row.share}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </figure>
      {mode !== "post" && view.yearNote !== null && (
        <p className="text-[12.5px] leading-[1.55] text-balance text-[#A5B4CB]">
          <NoBreakUnits text={view.yearNote} />
        </p>
      )}
    </div>
  );
}
