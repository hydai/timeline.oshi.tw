import { ChevronRight } from "lucide-react";
import type { ChannelRecapLink } from "@/lib/recap/entries";
import { PaletteAvatar } from "./recap/cards/PaletteAvatar";
import { NoBreakUnits } from "./recap/NoBreakUnits";

/**
 * The link on the page of a VTuber (UI §9.2, site redesign §9.5): a panel of the page's own colours, the whole of it one link, with the VTuber's small holo card at
 * its left end and an arrow in the quiet colour at its right end. It says which recap it leads to and, on a year's recap, which months there are besides. There
 * is nothing to close it with. The timeline draws it after the numbers of the VTuber, in the render that brings its content, so it never pushes the timeline down.
 * The link is a plain <a>, so that the recap loads as a page of its own.
 *
 * The small card is the frame of the fixed gradient, tilted 6 degrees to the left, with the VTuber's picture in it; it is decoration. The title begins with the
 * VTuber's name, whose first character is the initial that the card shows when the picture is missing. The title is the name of the VTuber and the words of the
 * period, and it wraps at a name of some length: it is balanced, and a number is held to its unit, so that no line ends on a lone character (hydai, 2026-12-09).
 *
 * The panel's colour, line and radius are `.tl-panel`'s, which is in no layer: only layout is put beside it. A pointer over the link underlines its title, and the
 * link has no transition, so that the ring of a focused link, which the page draws, does not fade in.
 */
export default function RecapChannelLink({ href, title, note, avatar }: ChannelRecapLink & { avatar: string | null }) {
  return (
    <a href={href} className="tl-panel group mt-3 flex min-h-14 items-center gap-3 px-3.5 py-2.5">
      <div aria-hidden="true" className="tl-holo h-[38px] w-[30px] flex-none -rotate-6 rounded-[7px] p-[3px]">
        <PaletteAvatar src={avatar} name={title} lazy={false} className="h-8 w-6 rounded-[5px]" initialSize="text-[11px]" />
      </div>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-snug text-balance text-[var(--tl-fg)] group-hover:underline"><NoBreakUnits text={title} /></span>
        {note && <span className="mt-0.5 block text-[12.5px] leading-snug text-[var(--tl-muted)]">{note}</span>}
      </span>
      <ChevronRight size={20} strokeWidth={2.2} aria-hidden="true" className="flex-none text-[var(--tl-muted)]" />
    </a>
  );
}
