"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { RECAP_FONT_VARIABLES } from "@/app/components/recap/fonts";
import RecapDeck from "@/app/components/recap/RecapDeck";
import { paletteVars } from "@/app/components/recap/surfaces";
import { DEFAULT_PALETTE, oklchOfHex, paletteOf, type Palette } from "@/lib/recap/palette";
import type { RecapDocument } from "@/lib/recap/types";
import { cardViews } from "@/lib/recap/views/labels";
import { monthDocument, recapContext, yearDebutDocument, yearDocument, yearEdgeDocument } from "@/test/fixtures/recap";

// The fixture deck of the recap redesign, which release 2's Task 17 deletes: the deck as the viewer draws it, around the fictional 汐月ミナ's
// November, or her year (?doc=year), her year at its edges (?doc=year-edge) or the year she debuted (?doc=year-debut), in the palette that
// ?palette= names.

/**
 * The palettes that a card is looked at in. `violet` is the colour that the mockups are drawn in, #6A58E0, taken through the same maths as
 * an avatar's colour; `default` is the palette of a channel with no colour; `bright` and `pastel` are the two other routes of Task 2.
 */
const PALETTES: Record<string, Palette> = {
  violet: paletteOf(oklchOfHex("#6A58E0"), null),
  default: DEFAULT_PALETTE,
  bright: paletteOf({ L: 0.86, C: 0.16, h: 95 }, null),
  pastel: paletteOf({ L: 0.82, C: 0.06, h: 340 }, null),
};

/**
 * The documents that ?doc= names, each built fresh, in a map keyed by plain strings: a name that an object has of its own, such as
 * `constructor`, finds nothing here. A name that is not here is the month.
 */
const DOCUMENTS = new Map<string, () => RecapDocument>([
  ["month", monthDocument],
  ["year", yearDocument],
  ["year-edge", yearEdgeDocument],
  ["year-debut", yearDebutDocument],
]);

/**
 * The deck, in the viewer's own root (RecapViewer): the fonts, the type of the recap, and the palette as variables. It is given the query
 * once and keeps it: the deck writes its own recap's address as it moves from card to card, and the router would follow that out of
 * ?palette= and ?doc=.
 */
function TrialDeck({ query }: { query: URLSearchParams }) {
  const name = query.get("palette") ?? "";
  const palette = Object.hasOwn(PALETTES, name) ? PALETTES[name]! : PALETTES.violet!;
  const build = DOCUMENTS.get(query.get("doc") ?? "") ?? monthDocument;
  const { ctx, views } = useMemo(() => {
    const context = recapContext(build());
    return { ctx: context, views: cardViews(context) };
  }, [build]);

  return (
    <div className={`${RECAP_FONT_VARIABLES} recap-type`} style={paletteVars(palette) as CSSProperties}>
      <RecapDeck ctx={ctx} views={views} />
    </div>
  );
}

export default function DeckTrial() {
  // The address is read in the browser, once the page has mounted: the server has none, and a first render that read it would not match
  // the HTML that the server sent. (`next dev` sends the default deck, and React keeps what the server sent where an attribute differs,
  // the palette's variables among them.)
  const [query, setQuery] = useState<URLSearchParams | null>(null);
  useEffect(() => {
    setQuery(new URLSearchParams(window.location.search));
  }, []);

  return query && <TrialDeck query={query} />;
}
