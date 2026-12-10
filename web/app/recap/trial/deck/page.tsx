import { notFound } from "next/navigation";
import DeckTrial from "./DeckTrial";

// The fixture deck of the recap redesign (plan Task 5): the deck of the fictional 汐月ミナ in any of four palettes, for putting the cards
// of Tasks 8 to 12 next to their mockups before there is any real data. Only a build made with NEXT_PUBLIC_RECAP_TRIAL=1 carries it, as
// the font pilot next to it does; every other build, production included, exports a not-found page here. It reads ?palette= and ?doc=
// from the address in the browser. Task 14 deletes this directory.
export default function RecapDeckTrialPage() {
  if (process.env.NEXT_PUBLIC_RECAP_TRIAL !== "1") notFound();
  return <DeckTrial />;
}
