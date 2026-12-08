import { memo } from "react";
import type { RecapContext } from "@/lib/recap/views/context";
import type { CardView } from "@/lib/recap/views/labels";
import { BookendsCard } from "./BookendsCard";
import { CalendarCard } from "./CalendarCard";
import { CoverCard } from "./CoverCard";
import { RecordsCard } from "./RecordsCard";
import { RhythmCard } from "./RhythmCard";
import { SummaryCard } from "./SummaryCard";
import { TotalsCard } from "./TotalsCard";

/** Where a card is drawn: on the recap page, or as a share image in the shape of a story or of a post. */
export type CardMode = "page" | "story" | "post";

/**
 * The body of one card, which the page and each share image draw from the same view (Tasks 12 to 15). `view.id` narrows the view
 * to the one card that draws it. A card that is not drawn yet is the words of the view: its label, its headline and its share line.
 *
 * It is memoized. The deck holds every card of a recap and draws itself again each time the card in view changes (its counter and
 * its dots are state). A body is a pure function of its view, which the viewer builds once, so a swipe draws none of the other
 * cards again, the calendar's 365 cells among them.
 */
export const CardBody = memo(function CardBody({ view, mode }: { view: CardView; mode: CardMode; ctx: RecapContext }) {
  switch (view.id) {
    case "cover": return <CoverCard view={view} mode={mode} />;
    case "totals": return <TotalsCard view={view} mode={mode} />;
    case "rhythm": return <RhythmCard view={view} mode={mode} />;
    case "calendar": return <CalendarCard view={view} mode={mode} />;
    case "records": return <RecordsCard view={view} mode={mode} />;
    case "bookends": return <BookendsCard view={view} mode={mode} />;
    case "summary": return <SummaryCard view={view} mode={mode} />;
    default:
      return (
        <div className="text-center">
          <p className="text-[13px] font-semibold text-[#CBD5E1]">{view.label}</p>
          <h2 className="mt-3 text-[28px] leading-tight font-black text-[#F8FAFC]">{view.headline}</h2>
          {view.shareLine && <p className="mt-4 text-[15px] text-[#E2E8F0]">{view.shareLine}</p>}
        </div>
      );
  }
});
