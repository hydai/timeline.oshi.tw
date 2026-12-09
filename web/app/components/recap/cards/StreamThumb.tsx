"use client";

import { useState } from "react";
import { Tv } from "lucide-react";
import type { StreamItem } from "@/lib/recap/views/context";

/** What the box of a stream with no picture calls its platform. */
const PLATFORM_NAMES: Record<StreamItem["platform"], string> = { youtube: "YouTube", twitch: "Twitch" };

/**
 * A stream's picture (UI §6.6): 16:9, 150 px wide, with the length over its bottom right corner. A stream with no picture, Twitch's
 * among them, and one whose picture does not load, is a dark box with a TV and the platform's name, so the card never shows a
 * broken image. The host of a picture may refuse a page that sends a referrer, so none is sent.
 *
 * A page loads its pictures late. An image of the card is captured from a stage that sits outside the screen, where a late
 * picture would never be asked for, so it passes `lazy={false}`.
 */
export function StreamThumb({ item, lazy = false }: { item: StreamItem; lazy?: boolean }) {
  // The address that failed, not a flag: a card that is given another picture tries it.
  const [failed, setFailed] = useState<string | null>(null);
  const picture = item.thumbnail && item.thumbnail !== failed ? item.thumbnail : null;
  return (
    <span className="relative block aspect-video w-[150px] flex-none overflow-hidden rounded-[12px] border border-[rgba(255,255,255,0.16)] bg-[#0B0818]">
      {picture ? (
        <img
          src={picture}
          alt=""
          referrerPolicy="no-referrer"
          loading={lazy ? "lazy" : undefined}
          className="h-full w-full object-cover"
          onError={() => setFailed(picture)}
        />
      ) : (
        <span
          data-thumb-placeholder
          className="relative flex h-full w-full items-center justify-center bg-[linear-gradient(135deg,#1B1838,#0B0818)] text-[#CBD5E1]"
        >
          <Tv size={24} strokeWidth={2} aria-hidden />
          <span className="absolute bottom-1.5 left-2 text-[11px] font-bold">{PLATFORM_NAMES[item.platform]}</span>
        </span>
      )}
      <span className="absolute right-1.5 bottom-1.5 rounded-[4px] bg-[rgba(0,0,0,0.72)] px-[5px] py-px text-[11px] font-bold text-[#F8FAFC] tabular-nums">
        {item.length}
      </span>
    </span>
  );
}
