import { ArchetypeCard } from "@/app/components/recap/cards/ArchetypeCard";
import { BadgesCard } from "@/app/components/recap/cards/BadgesCard";
import type { CardMode } from "@/app/components/recap/cards/CardBody";
import { MilestonesCard } from "@/app/components/recap/cards/MilestonesCard";
import { PlatformsCard } from "@/app/components/recap/cards/PlatformsCard";
import { SeriesCard } from "@/app/components/recap/cards/SeriesCard";
import type { RecapContext } from "@/lib/recap/views/context";
import { milestonesView, platformsView, seriesView } from "@/lib/recap/views/content";
import { archetypeView, badgesView } from "@/lib/recap/views/labels";
import { recapContext, yearDocument } from "../fixtures/recap";

// What the tests of the year's five cards share: the numbers that an element holds to their units, what would hold a headline to one line or
// cut it, the year of a VTuber who has one more or one less of something, and each card drawn from its view.

/** The glued parts of an element: the numbers that NoBreakUnits holds to their units. */
export const gluedIn = (element: Element) => [...element.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent);

/**
 * What would hold a headline to one line, or cut it short, whatever it says. A post headline is sized so that its common
 * copy is one line in the 312 px body, and the copy that cannot fit wraps, balanced and whole, under HEADLINE. It is never held to a
 * line with nowrap, which would run it out of the image, and never cut.
 */
export const HELD_OR_CUT = /(^|\s)(whitespace-nowrap|whitespace-pre|truncate|overflow-hidden|text-ellipsis|line-clamp-\d+)(\s|$)/;

/** The year with `change` applied to its document: the way a test makes the VTuber who has one more or one less of something. */
export function year(change: (doc: ReturnType<typeof yearDocument>) => void): RecapContext {
  const doc = yearDocument();
  change(doc);
  return recapContext(doc);
}

export const seriesCard = (mode: CardMode, ctx = recapContext()) => <SeriesCard view={seriesView(ctx)} mode={mode} />;
export const platformsCard = (mode: CardMode, ctx = recapContext()) => <PlatformsCard view={platformsView(ctx)} mode={mode} />;
export const milestonesCard = (mode: CardMode, ctx = recapContext()) => <MilestonesCard view={milestonesView(ctx)} mode={mode} />;
export const archetypeCard = (mode: CardMode, ctx = recapContext()) => <ArchetypeCard view={archetypeView(ctx)} mode={mode} />;
export const badgesCard = (mode: CardMode, ctx = recapContext()) => <BadgesCard view={badgesView(ctx)} mode={mode} />;
