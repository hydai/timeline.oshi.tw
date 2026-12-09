import type { SummaryView } from "@/lib/recap/views/labels";
import ChannelAvatar from "@/app/components/ChannelAvatar";
import { glueUnits, NoBreakUnits } from "../NoBreakUnits";
import type { CardMode } from "./CardBody";
import { PANEL } from "./panel";

interface Sizes {
  gap: string;
  headGap: string;
  avatar: number;
  headline: string;
  small: string;
  hours: string;
  hoursLong: string;
  unit: string;
  boxValue: string;
  boxLabel: string;
  badge: string;
  footnote: string;
}

/**
 * The sizes of each mode, from the canvas of the design: the page is RecapSummary (the name 22 px, the hours 72 px), the story is
 * ShareStory (the hours 76 px) and the post is SharePost, except for its head.
 *
 * The head of a post is the tight one. It holds the avatar, the name column and the hours block, which UI §7.4 moves to the top
 * right, in the 312 px that a 360 px post leaves inside its margins. At the 48 px avatar, 20 px name and 52 px hours of SharePost
 * the name had room for about six characters, and a longer name lost 「的 2026」 to its clamp. So the post's head takes the avatar and
 * the name of the post card of the design, ShareCardPost (36 px, 16 px), and an hours block of 105 px for 「512」: three digits at
 * 46 px beside 「小時」, or 109 px for 「1,620」, four digits at 30 px. The font has no tabular figures, so the block is as wide as
 * the digits of the total: 85 px for 「111」, 122 px for 「360」, 127 px for 「900」. The name column is what the 256 px leave: 171 px for
 * 「111」, 151 px for 「512」, 129 px for 「900」. It always holds a name of four characters and 「的 2026」 (124 px) on one line, and one
 * of five characters (140 px) when the digits of the total are narrow; otherwise, and for a longer name, the period takes a row
 * under the name.
 */
const SIZES: Record<CardMode, Sizes> = {
  page: {
    gap: "gap-3", headGap: "gap-3", avatar: 52, headline: "text-[22px]", small: "text-[12px]", hours: "text-[72px]", hoursLong: "text-[60px]", unit: "text-[20px]",
    boxValue: "text-[22px]", boxLabel: "text-[11px]", badge: "text-[12px]", footnote: "text-[11px]",
  },
  story: {
    gap: "gap-3", headGap: "gap-3", avatar: 52, headline: "text-[22px]", small: "text-[11px]", hours: "text-[76px]", hoursLong: "text-[60px]", unit: "text-[20px]",
    boxValue: "text-[20px]", boxLabel: "text-[10.5px]", badge: "text-[11px]", footnote: "text-[10px]",
  },
  post: {
    gap: "gap-2.5", headGap: "gap-2.5", avatar: 36, headline: "text-[16px]", small: "text-[10px]", hours: "text-[46px]", hoursLong: "text-[30px]", unit: "text-[16px]",
    boxValue: "text-[19px]", boxLabel: "text-[10px]", badge: "text-[10.5px]", footnote: "text-[9.5px]",
  },
};

/**
 * The headline in its two parts, where the view joins them: the channel's name and the period after it, 「汐月ミナ」 and
 * 「的 2026」. A name is clamped to two lines; the period never is, so it is a part of its own. The period is also held on one
 * line, so that the headline breaks only between the two: a month's 「的 2026 年 11 月」 is 115 px at 16 px, which the name column
 * (about 128 px at the narrowest, for a total such as 400) holds, and it never splits.
 */
function headlineParts(view: SummaryView): { name: string; period: string } {
  return view.headline.startsWith(view.name)
    ? { name: view.name, period: view.headline.slice(view.name.length) }
    : { name: view.headline, period: "" };
}

const BOX = `rounded-[16px] ${PANEL}`;
const LINK = "-my-3 px-1 py-3 whitespace-nowrap text-[#F9A8D4] hover:text-[#FBCFE8]";

/**
 * The summary (UI §6.14), which is the share image of the period: who it is, the hours, the boxes, the archetype, the badges, the
 * address and the note on the numbers. A month has its highlights in place of the archetype and the badges, as sentences.
 *
 * The page adds the two links over the share button, 「統計方式」 and 「數字不對？」, which are not on an image. The story and the
 * post hold the same words as plain text, and the post moves the hours to the top right (UI §7.4).
 */
export function SummaryCard({ view, mode }: { view: SummaryView; mode: CardMode }) {
  const sizes = SIZES[mode];
  const post = mode === "post";
  const { name, period } = headlineParts(view);
  const hours = (
    <div data-testid="summary-hours" className={`flex flex-col gap-1 ${post ? "ml-auto flex-none items-end" : ""}`}>
      <p className={`${sizes.small} text-balance text-[#A5B4CB]`}><NoBreakUnits text={view.lead} /></p>
      <p className="flex items-baseline gap-1.5">
        <span className={`${view.hours.length > 3 ? sizes.hoursLong : sizes.hours} leading-none font-black tracking-[-0.04em] text-[#F8FAFC] tabular-nums`}>
          {view.hours}
        </span>{" "}
        <span className={`${sizes.unit} font-black whitespace-nowrap text-[#F9A8D4]`}>小時</span>
      </p>
    </div>
  );
  return (
    <div className={`flex flex-col ${sizes.gap}`}>
      <div data-testid="summary-head" className={`flex items-center ${sizes.headGap}`}>
        <ChannelAvatar
          src={view.avatar}
          name={view.name}
          size={sizes.avatar}
          className="shadow-[0_0_0_3px_rgba(255,255,255,0.10)]"
          lazy={mode === "page"}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          {/* The two parts are two blocks to a browser, which reads a space between them: the label gives a screen reader the headline whole. */}
          <h2
            title={view.headline}
            aria-label={view.headline}
            className={`flex flex-wrap items-start ${sizes.headline} leading-[1.2] font-black text-balance text-[#F8FAFC]`}
          >
            {/* The clamp holds nothing but text, so that the share image draws its 「…」 (glueUnits). */}
            <span className="line-clamp-2 max-w-full min-w-0">{glueUnits(name)}</span>
            {period !== "" && <span className="whitespace-nowrap"><NoBreakUnits text={period} /></span>}
          </h2>
          <p className={`${sizes.small} text-balance text-[#A5B4CB]`}><NoBreakUnits text={view.coverage} /></p>
        </div>
        {post && hours}
      </div>
      {!post && hours}
      <div className={`grid gap-2 ${view.boxes.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {view.boxes.map((box) => (
          <div key={box.label} className={`flex min-w-0 flex-col gap-0.5 ${BOX} px-2.5 py-2.5`}>
            <span className={`${sizes.boxValue} leading-tight font-black text-[#F8FAFC] tabular-nums`}>{box.value}</span>
            <span className={`${sizes.boxLabel} text-balance text-[#CBD5E1]`}>{box.label}</span>
          </div>
        ))}
      </div>
      {view.highlights.map((text) => (
        <p key={text} className={`${BOX} px-3 py-2.5 text-[14px] font-bold text-balance text-[#E2E8F0]`}><NoBreakUnits text={text} /></p>
      ))}
      {view.archetype !== null && (
        <div className={`flex items-center justify-between gap-2 ${BOX} px-3 py-2.5`}>
          <span className={`${sizes.boxLabel} text-balance text-[#CBD5E1]`}>型態</span>
          <span className="text-[17px] font-black text-balance text-[#F9A8D4]">{view.archetype}</span>
        </div>
      )}
      {view.badges.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {!post && <p className={`${sizes.boxLabel} text-balance text-[#A5B4CB]`}>成就</p>}
          <div className="flex flex-wrap gap-1.5">
            {view.badges.map((name) => (
              <span
                key={name}
                className={`rounded-[10px] border border-[rgba(255,255,255,0.16)] bg-[rgba(255,255,255,0.08)] px-[9px] py-1 ${sizes.badge} font-bold whitespace-nowrap text-[#E2E8F0]`}
              >
                {name}
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-col gap-0.5">
        <p className={`${sizes.small} font-bold break-words text-[#E2E8F0]`}>{view.url}</p>
        <p className={`${sizes.footnote} text-balance text-[#A5B4CB]`}>{view.footnote}</p>
      </div>
      {mode === "page" && (
        <p className="flex items-center justify-center gap-3 text-[13px] font-bold">
          <a href="/recap/about" className={LINK}>統計方式</a>
          <span aria-hidden="true" className="text-[#A5B4CB]">·</span>
          <a href="/recap/about#report" className={LINK}>數字不對？</a>
        </p>
      )}
    </div>
  );
}
