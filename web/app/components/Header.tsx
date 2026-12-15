"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Clock } from "lucide-react";
import NumberText from "./NumberText";
import ThemeToggle from "./ThemeToggle";
import { formatClock, formatRelativeTime } from "@/lib/time";

/**
 * The time of day in Taipei, in a pill of the card's colours, rendered only after mount.
 *
 * The site is a static export, so anything derived from Date.now() would otherwise be
 * frozen into the prerendered HTML and mismatch on hydration. React reacts to a text
 * mismatch by discarding the server markup and re-rendering the root — and the root
 * layout owns <html>, so that rewrites its className and wipes the `dark` class the
 * no-flash script set, resetting the theme to light on every reload.
 *
 * The pill holds the time alone: the day is written on the day stickers of the rail. It is 34 px high, which makes the 18 px radius of `.tl-panel` a full
 * round. Only its icon is in the site's pink; the time stays in the colour of the page's text, as the mockup draws it. Under 339 px the pill leaves its icon
 * out: the wordmark, the pill and the toggle need a row of 306 px, a screen of 320 px leaves 288, and without the icon (21 px with the gap after it) the
 * wordmark ends before the pill from 320 up.
 */
function ClockPill({ nowMs }: { nowMs: number }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted) return null;

  return (
    <span className="tl-panel inline-flex h-[34px] flex-none items-center gap-1.5 px-3">
      <Clock size={15} strokeWidth={2.2} className="text-[var(--tl-pink)] max-[339px]:hidden" aria-hidden />
      <span className="tl-num text-[15px] leading-none tabular-nums">{formatClock(new Date(nowMs).toISOString())}</span>
    </span>
  );
}

/**
 * The top bar, in two forms. The home page has the wordmark, which is the page's heading, then the clock and the theme toggle. A page with one
 * VTuber selected, however it was chosen, has the way back to all of them where the wordmark was, no clock and the toggle. It has no heading of its
 * own here: the VTuber's name, which the content shows, names the page. Under either is how fresh the data is, once there is data to describe.
 *
 * Every control is 44 px high, and none of them draws a focus ring: the page's (`.tl-page :focus-visible`) is the one. On a VTuber's page the row reaches
 * past the page's 16 px margins, 10 px on the left and 4 px on the right, so that on a phone the arrow of the way back, after the 6 px of room that the
 * link has of its own, and the toggle are 12 px from the edge of the screen.
 */
export default function Header({ updatedAt, nowMs, page = "home" }: { updatedAt: string; nowMs: number; page?: "home" | "vtuber" }) {
  const vtuber = page === "vtuber";
  return (
    <header className={vtuber ? "mb-4 pt-3" : "mb-4 pt-4"}>
      <div className={vtuber ? "-ml-2.5 -mr-1 flex items-center gap-2" : "flex items-center gap-2"}>
        {vtuber ? (
          <div className="min-w-0 flex-1">
            <Link href="/" className="inline-flex h-11 items-center gap-0.5 px-1.5 text-[15px]">
              <ChevronLeft size={20} strokeWidth={2.2} aria-hidden />
              所有 VTuber
            </Link>
          </div>
        ) : (
          <h1 className="min-w-0 flex-1 text-[22px] sm:text-[26px]">
            <Link href="/" aria-label="timeline.oshi.tw 首頁" className="inline-flex h-11 items-center">
              {/* One item of the link's row, so that the address is laid out as one run of text. */}
              <span>timeline<span className="text-[var(--tl-pink)]">.</span>oshi.tw</span>
            </Link>
          </h1>
        )}
        {/* The rail is read against the current time, so the home page states it outright. */}
        {!vtuber && <ClockPill nowMs={nowMs} />}
        <ThemeToggle />
      </div>
      {/* The only thing worth adding to the row is how fresh the data is, and only once there is data to describe. */}
      {updatedAt && (
        <p className="mt-0.5 text-xs text-[var(--tl-muted)]">
          <NumberText text={`資料更新於 ${formatRelativeTime(updatedAt, nowMs)}`} />
        </p>
      )}
    </header>
  );
}
