import { notFound } from "next/navigation";
import { RECAP_FONT_VARIABLES } from "@/app/components/recap/fonts";
import FontTrial from "./FontTrial";

// The font pilot of the recap redesign (plan Task 1, spec §12). Only a build made with NEXT_PUBLIC_RECAP_TRIAL=1 carries it, the gate
// that the share-image trial of 2026-12-08 used; every other build, production included, exports a not-found page here. Task 14
// deletes this directory.
export default function RecapFontTrialPage() {
  if (process.env.NEXT_PUBLIC_RECAP_TRIAL !== "1") notFound();
  return (
    <div className={RECAP_FONT_VARIABLES}>
      <FontTrial />
    </div>
  );
}
