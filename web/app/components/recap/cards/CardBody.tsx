import { memo } from "react";
import type { RecapContext } from "@/lib/recap/views/context";
import type { CardView } from "@/lib/recap/views/labels";
import { ArchetypeCard } from "./ArchetypeCard";
import { BadgesCard } from "./BadgesCard";
import { BookendsCard } from "./BookendsCard";
import { CalendarCard } from "./CalendarCard";
import { CoverCard } from "./CoverCard";
import { HighlightCard } from "./HighlightCard";
import { LongestCard } from "./LongestCard";
import { MilestonesCard } from "./MilestonesCard";
import { NightCard } from "./NightCard";
import { PlatformsCard } from "./PlatformsCard";
import { RhythmCard } from "./RhythmCard";
import { SeriesCard } from "./SeriesCard";
import { StampsCard } from "./StampsCard";
import { SummaryCard } from "./SummaryCard";
import { TeaseCard } from "./TeaseCard";
import { TotalsCard } from "./TotalsCard";

/** Where a card is drawn: on the recap page, or as a share image in the shape of a story or of a post. */
export type CardMode = "page" | "story" | "post";

/**
 * The body of one card, which the page and each share image draw from the same view (Tasks 12 to 15). `view.id` narrows the view
 * to the one card that draws it, and every card of phase 1 has one, so the switch has no case left over.
 *
 * It is memoized. The deck holds every card of a recap and draws itself again each time the card in view changes (its counter and
 * its dots are state). A body is a pure function of its view, which the viewer builds once, so a swipe draws none of the other
 * cards again, the calendar's 365 cells among them.
 */
export const CardBody = memo(function CardBody({ view, mode }: { view: CardView; mode: CardMode; ctx: RecapContext }) {
  switch (view.id) {
    case "cover": return <CoverCard view={view} mode={mode} />;
    case "tease": return <TeaseCard view={view} mode={mode} />;
    case "totals": return <TotalsCard view={view} mode={mode} />;
    case "rhythm": return <RhythmCard view={view} mode={mode} />;
    // A month's calendar is its stamp card, and a year keeps the calendar it has: the stamp card is the one with a `variant`.
    case "calendar": return "variant" in view ? <StampsCard view={view} mode={mode} /> : <CalendarCard view={view} mode={mode} />;
    case "longest": return <LongestCard view={view} mode={mode} />;
    case "night": return <NightCard view={view} mode={mode} />;
    case "bookends": return <BookendsCard view={view} mode={mode} />;
    case "highlight": return <HighlightCard view={view} mode={mode} />;
    case "series": return <SeriesCard view={view} mode={mode} />;
    case "platforms": return <PlatformsCard view={view} mode={mode} />;
    case "milestones": return <MilestonesCard view={view} mode={mode} />;
    case "archetype": return <ArchetypeCard view={view} mode={mode} />;
    case "badges": return <BadgesCard view={view} mode={mode} />;
    case "summary": return <SummaryCard view={view} mode={mode} />;
  }
});
