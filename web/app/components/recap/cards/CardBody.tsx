import type { RecapContext } from "@/lib/recap/views/context";
import type { CardView } from "@/lib/recap/views/labels";

/** Where a card is drawn: on the recap page, or as a share image in the shape of a story or of a post. */
export type CardMode = "page" | "story" | "post";

/**
 * The body of one card, which the page and each share image draw from the same view (Tasks 12 to 15). Until the cards are drawn
 * it is the words of the view: the card's label, its headline and its share line.
 */
export function CardBody({ view }: { view: CardView; mode: CardMode; ctx: RecapContext }) {
  return (
    <div className="text-center">
      <p className="text-[13px] font-semibold text-[#CBD5E1]">{view.label}</p>
      <h2 className="mt-3 text-[28px] leading-tight font-black text-[#F8FAFC]">{view.headline}</h2>
      {view.shareLine && <p className="mt-4 text-[15px] text-[#E2E8F0]">{view.shareLine}</p>}
    </div>
  );
}
