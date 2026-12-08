import type { Metadata } from "next";
import RecapNotFound from "@/app/components/recap/RecapNotFound";

// A slug or a year that has no page cannot be built in a static export, so this page is `out/recap/404.html`, which Cloudflare
// Pages serves for any address under /recap that is not a file (plan decision 20). It says what every missing recap says.
export const metadata: Metadata = {
  title: "找不到這份回顧｜timeline.oshi.tw",
  robots: { index: false },
};

export default function RecapNotFoundPage() {
  return <RecapNotFound others={[]} />;
}
