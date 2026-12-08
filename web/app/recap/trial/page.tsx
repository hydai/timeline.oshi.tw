import { notFound } from "next/navigation";
import ShareTrial from "./ShareTrial";

// Only a build made with NEXT_PUBLIC_RECAP_TRIAL=1 carries the trial (UI §7.5). Every other
// build, production included, exports a not-found page here.
export default function RecapShareTrialPage() {
  if (process.env.NEXT_PUBLIC_RECAP_TRIAL !== "1") notFound();
  return <ShareTrial />;
}
