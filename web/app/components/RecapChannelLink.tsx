import { ChevronRight } from "lucide-react";
import type { ChannelRecapLink } from "@/lib/recap/entries";
import NightBackground from "./recap/NightBackground";
import { NoBreakUnits } from "./recap/NoBreakUnits";

/**
 * The link on the page of a VTuber (UI §9.2): a row of the night on the site's light look, the whole of it one link, with an arrow at its right
 * end. It says which recap it leads to and, on a year's recap, which months there are besides. There is nothing to close it with. The timeline
 * draws it after the name of the channel, in the render that brings its content, so it never pushes the timeline down. The link is a plain <a>,
 * so that the recap loads as a page of its own (plan decision 14).
 *
 * The title is the name of the VTuber and the words of the period, and it wraps at a name of some length: it is balanced, and a number is held
 * to its unit, so that no line ends on a lone character (hydai, 2026-12-09).
 */
export default function RecapChannelLink({ href, title, note }: ChannelRecapLink) {
  return (
    <NightBackground className="relative mb-3 rounded-[20px]">
      <a href={href} className="relative flex min-h-14 items-center gap-3 rounded-[20px] px-5 py-3 hover:bg-[rgba(255,255,255,0.06)]">
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] leading-snug font-semibold text-balance text-[#F8FAFC]"><NoBreakUnits text={title} /></span>
          {note && <span className="mt-0.5 block text-[13px] leading-snug text-[#CBD5E1]">{note}</span>}
        </span>
        <ChevronRight size={20} aria-hidden="true" className="flex-none text-[#F9A8D4]" />
      </a>
    </NightBackground>
  );
}
