import { ChevronDown } from "lucide-react";
import type { CoverView } from "@/lib/recap/views/basics";
import { NoBreakUnits } from "../NoBreakUnits";
import { RingedAvatar } from "../RingedAvatar";
import type { CardMode } from "./CardBody";

/**
 * The size of the VTuber's name: 16 px. The page sets it in the browser's own text size, like the rest of its type; a share image is a
 * picture of fixed size, and must not grow with the reader's text size, so its 16 px is a fixed one (Ruling R44).
 */
const NAME_SIZE: Record<CardMode, string> = {
  page: "text-base",
  story: "text-[16px]",
  post: "text-[16px]",
};

/** The title's size in each mode. A post's stays on one line, so it is the size the longest title, a month's, fits in 312 px. */
const TITLE_SIZE: Record<CardMode, string> = {
  page: "text-[40px]",
  story: "text-[36px]",
  post: "text-[26px] whitespace-nowrap",
};

const PANEL_PILL = "rounded-[28px] border border-[rgba(255,255,255,0.14)] bg-[rgba(255,255,255,0.08)]";

/**
 * The cover (UI §6.1): the avatar, the VTuber's name and group, the title of the recap, what the numbers cover and what they
 * are, and the way into the channel's other recaps. The page adds the note, the links and the hint to swipe; the story and the
 * post (UI §7.4) are the avatar, the name, the title and the coverage, with the avatar smaller in a post, and nothing to press.
 *
 * The title is one balanced block in the gradient: 「2026 直播回顧」 is on one line in a phone's width, and a month's, which
 * is not, breaks between 「11 月」 and 「直播回顧」, because the numbers are held to their units by NoBreakUnits. The name wraps
 * to two lines at most, so a name of 22 characters leaves the title where it is.
 */
export function CoverCard({ view, mode }: { view: CoverView; mode: CardMode }) {
  const page = mode === "page";
  return (
    <div className="flex flex-col items-start gap-[18px]">
      <RingedAvatar src={view.avatar} name={view.name} size={mode === "post" ? 80 : 112} ring={mode === "post" ? 3 : 4} lazy={page} />
      <div className="flex w-full min-w-0 flex-col gap-2.5">
        <div className="flex flex-col gap-0.5">
          <p title={view.name} className={`line-clamp-2 ${NAME_SIZE[mode]} font-bold text-balance text-[#E2E8F0]`}>{view.name}</p>
          <p className="text-[13px] font-semibold text-balance text-[#A5B4CB]">{view.group}</p>
        </div>
        <h2 className={`recap-gradient-text ${TITLE_SIZE[mode]} leading-[1.08] font-black tracking-[-0.02em] text-balance`}>
          <NoBreakUnits text={view.headline} />
        </h2>
      </div>
      <div className="flex max-w-full flex-col items-start gap-2">
        <p className={`${PANEL_PILL} px-3 py-[7px] text-[13px] font-semibold whitespace-nowrap text-[#E2E8F0]`}>{view.coverage}</p>
        {page && <p className="text-[12px] text-balance text-[#A5B4CB]"><NoBreakUnits text={view.note} /></p>}
      </div>
      {page && view.linksHeading !== null && (
        <nav aria-label={view.linksHeading} className="flex flex-wrap items-center gap-x-1.5 gap-y-3 text-[13px] font-bold">
          <span aria-hidden="true" className="font-semibold text-[#A5B4CB]">{view.linksHeading}</span>
          {view.links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="-my-3 px-1.5 py-3 whitespace-nowrap text-[#F9A8D4] hover:text-[#FBCFE8]"
            >
              {link.label}
            </a>
          ))}
        </nav>
      )}
      {page && (
        <p className="inline-flex items-center gap-1 text-[13px] font-semibold text-balance text-[#A5B4CB]">
          {view.hint}
          <ChevronDown size={16} strokeWidth={2} aria-hidden />
        </p>
      )}
    </div>
  );
}
