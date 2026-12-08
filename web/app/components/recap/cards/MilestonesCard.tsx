import { ExternalLink } from "lucide-react";
import type { MilestoneItem, MilestonesView } from "@/lib/recap/views/content";
import { glueUnits, NoBreakUnits } from "../NoBreakUnits";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { PANEL } from "./panel";

interface Sizes {
  gap: string;
  headline: string;
  /** The padding of the list's panel, the space between its items, and the width of the box that holds a date. */
  panel: string;
  items: string;
  date: string;
  text: string;
  detail: string;
  box: string;
}

/**
 * The page is RecapMilestones of the design (the headline 30 px, the items 15 px). The story shows each milestone as the page does,
 * with the words of an anniversary clamped to two lines, and the box of the totals under the list. The post is the compact one: a
 * headline of one line, at the size where the longest wording the rules give, 「timeline 上累計 5,000 小時」, takes 282 px of 312, and
 * a threshold of 10,000 hours would still fit (at 24 px the one takes 307 px, and the other would not fit), and the list with a date
 * and a line for each milestone.
 */
const SIZES: Record<CardMode, Sizes> = {
  page: {
    gap: "gap-3.5", headline: "text-[30px]", panel: "px-4 py-1", items: "py-3", date: "w-[54px] py-2 text-[15px]", text: "text-[15px]",
    detail: "text-[13px]", box: "px-4 py-3.5",
  },
  story: {
    gap: "gap-3", headline: "text-[32px]", panel: "px-3.5 py-1", items: "py-2.5", date: "w-[52px] py-1.5 text-[15px]", text: "text-[15px]",
    detail: "line-clamp-2 text-[13px]", box: "px-3.5 py-3",
  },
  post: {
    gap: "gap-2.5", headline: "text-[22px] whitespace-nowrap", panel: "px-3 py-0.5", items: "py-2", date: "w-[50px] py-1 text-[14px]",
    text: "text-[15px]", detail: "", box: "",
  },
};

/** 「看這一場」, or 「前往 Twitch 頻道」 for a Twitch stream: in a new tab, reaching 44 px with the padding that its negative margin takes back. */
function WatchLink({ link }: { link: NonNullable<MilestoneItem["link"]> }) {
  return (
    <a
      href={link.href}
      target="_blank"
      rel="noopener noreferrer"
      className="-my-3 inline-flex items-center gap-[3px] self-start py-3 pr-3 text-[13px] font-bold whitespace-nowrap text-[#F9A8D4] hover:text-[#FBCFE8]"
    >
      {link.label}
      <ExternalLink size={13} strokeWidth={2.2} aria-hidden />
    </a>
  );
}

/** One milestone: its date in a box, its words, what the stream was when it was an anniversary, and on the page the way to the stream. */
function Item({ item, mode }: { item: MilestoneItem; mode: CardMode }) {
  const sizes = SIZES[mode];
  return (
    <li data-testid="milestone-item" className={`grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 ${sizes.items}`}>
      <span
        data-testid="milestone-date"
        className={`${sizes.date} rounded-[14px] bg-[rgba(255,255,255,0.08)] text-center leading-none font-black whitespace-nowrap text-[#F8FAFC] tabular-nums`}
      >
        {item.date}
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <p data-testid="milestone-text" className={`${sizes.text} leading-[1.35] font-bold ${HEADLINE} text-[#F8FAFC]`}>
          <NoBreakUnits text={item.text} />
        </p>
        {mode !== "post" && item.detail !== null && (
          // The title of the stream is the VTuber's own words, so it is not balanced (that would cut it in two); `text-pretty` keeps its last line from being a character or two.
          // The story clamps it, so it holds nothing but text, with its numbers held to their units by no-break spaces: the share image draws the 「…」 of a clamp only on such an element (glueUnits). The page does the same, for one way of writing it.
          <p title={item.detail} className={`${sizes.detail} leading-[1.5] text-pretty text-[#CBD5E1] [overflow-wrap:anywhere]`}>
            {glueUnits(item.detail)}
          </p>
        )}
        {mode === "page" && item.link && <WatchLink link={item.link} />}
      </div>
    </li>
  );
}

/**
 * The milestones (UI §6.10): the headline is the anniversary, else the debut, else the largest threshold of timeline's own count
 * the period crossed, and the list has every one of them by date. The page links each to the stream that marks it, in a new tab, to
 * its page, or for a Twitch stream, which has none, to the channel, or to nothing when the channel has no Twitch page (Review Focus
 * 3). Under the list is the box of what the VTuber has on timeline in all, and the day those records start, which is on the night
 * and not in the box. The story and the post (UI §7.4) are the same as plain text: the story with the box, the post without it.
 */
export function MilestonesCard({ view, mode }: { view: MilestonesView; mode: CardMode }) {
  const sizes = SIZES[mode];
  const { lifetime } = view;
  return (
    <div className={`flex flex-col ${sizes.gap}`}>
      <p className="text-[13px] font-bold tracking-[0.06em] text-balance text-[#A5B4CB]">{view.label}</p>
      <h2 className={`${sizes.headline} leading-[1.25] font-black ${HEADLINE} text-[#F8FAFC]`}>
        <NoBreakUnits text={view.headline} />
      </h2>
      <ol className={`flex flex-col divide-y divide-[rgba(255,255,255,0.10)] rounded-[24px] ${PANEL} ${sizes.panel}`}>
        {view.items.map((item) => (
          <Item key={`${item.date}-${item.text}`} item={item} mode={mode} />
        ))}
      </ol>
      {mode !== "post" && lifetime !== null && (
        <>
          <div data-testid="lifetime-box" className={`flex flex-col gap-1 rounded-[20px] ${PANEL} ${sizes.box}`}>
            <p className="text-[12.5px] font-bold text-balance text-[#CBD5E1]">{lifetime.lead}</p>
            <p className="text-[22px] leading-[1.25] font-black text-balance text-[#F8FAFC]">
              <NoBreakUnits text={lifetime.value} />
            </p>
          </div>
          <p className="text-[12px] leading-[1.5] text-balance text-[#A5B4CB]">
            <NoBreakUnits text={lifetime.note} />
          </p>
        </>
      )}
    </div>
  );
}
