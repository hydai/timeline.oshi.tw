"use client";

import { useId, useState } from "react";
import { X } from "lucide-react";
import { bannerDismissKey } from "@/lib/recap/entries";
import NightBackground from "./recap/NightBackground";

// The banner on the home page (UI §9.1): a block of the night on the site's light look, which leads to the hub. The timeline draws it inside
// its content, so it comes in the render that brings the content, and a reader who has closed it is known in that same render (plan decision
// 15): it never shows and goes, and it never pushes the timeline down. A reader's closing is kept in the browser's storage, one key for each
// year (`bannerDismissKey`). The link is a plain <a>, so that the hub loads as a page of its own (plan decision 14).
// The close button is in the top right corner, beside the label, so the label is the one that keeps room for it. The headline is below the
// button and takes the whole width: at 390 px that is 318 px for its 280, where room for the button would leave 274 and 「久？」 alone on a row.
// The link's name starts with what it says (WCAG 2.5.3, Label in Name), so that a reader who speaks to the page can say what they see.
// The headline and the description are balanced (`text-balance`), so that a row of two characters does not stand alone at the end of either.

const COPY = {
  heading: "你推這一年播了多久？",
  text: "最常幾點開台、最長的一場有多長，點進去就知道。",
} as const;

/**
 * Whether the browser was told to leave the banner of `year` shut. It is read when the banner first renders, and that is on the client only:
 * the timeline's content is not in the exported HTML. A browser that will not let the page read its storage leaves the banner open.
 */
function wasClosed(year: number): boolean {
  try {
    return localStorage.getItem(bannerDismissKey(year)) !== null;
  } catch {
    return false;
  }
}

export default function RecapBanner({ year }: { year: number }) {
  const [closed, setClosed] = useState(() => wasClosed(year));
  const labelId = useId();
  if (closed) return null;

  const close = () => {
    setClosed(true);
    try {
      localStorage.setItem(bannerDismissKey(year), "1");
    } catch {
      // A browser that keeps nothing still closes it, for as long as the page is open.
    }
  };

  return (
    <NightBackground className="relative mb-3 rounded-[24px]">
      <section aria-labelledby={labelId} className="relative px-5 py-5">
        <p id={labelId} className="pr-11 text-[13px] font-semibold text-[#F9A8D4]">{year} 直播回顧</p>
        <h2 className="mt-2 text-[28px] leading-tight font-black text-balance text-[#F8FAFC]">{COPY.heading}</h2>
        <p className="mt-3 text-[15px] leading-relaxed text-balance text-[#E2E8F0]">{COPY.text}</p>
        <a
          href="/recap"
          aria-label={`去看看 ${year} 直播回顧`}
          className="mt-5 inline-flex min-h-12 items-center justify-center rounded-[28px] bg-[#DB2777] px-8 text-[15px] font-semibold text-white shadow-[0_10px_30px_rgba(219,39,119,0.45)]"
        >
          去看看
        </a>
        <button
          type="button"
          aria-label="關閉回顧橫幅"
          onClick={close}
          className="absolute top-1 right-1 flex h-11 w-11 items-center justify-center rounded-full text-[#E2E8F0] hover:bg-[rgba(255,255,255,0.10)]"
        >
          <X size={20} aria-hidden="true" />
        </button>
      </section>
    </NightBackground>
  );
}
