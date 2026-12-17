"use client";
import { useState, type CSSProperties } from "react";
import { Play } from "lucide-react";
import { bigCardWords } from "@/lib/live-time";
import type { TimelineItem } from "@/lib/types";
import { useChannelPalette } from "./LooksContext";
import NumberText from "./NumberText";
import { paletteVars } from "./recap/surfaces";
import { LiveSticker, ThumbnailFallback } from "./StreamCard";

/** The size of the avatar that stands where a picture is not: the box is a 16:9 one across the card, which the 34 px of a small card's would leave empty. */
const FALLBACK_AVATAR = 72;

type StreamItem = Extract<TimelineItem, { kind: "live" | "upcoming" }>;

/**
 * The big card of a VTuber's page (site redesign §9.4), for the stream that the page lists first: a 16:9 thumbnail, with the LIVE sticker when the stream is on air
 * and, where it has no picture or the picture does not load, the VTuber on dotted soft; under it the title, at most two lines and balanced (`text-balance`), so that a
 * character or two does not stand alone on its last line, a line that says when the stream began or starts and how long it has run or is to wait (`bigCardWords`), and a
 * button that is the way to it, 「去看直播」 for a stream on air and 「先去等」 for one to come. There is no button for a stream with no address. The card is not a link, so it
 * does not lift under a pointer: the button is the one link in it.
 *
 * From 640 px the card is a row (§11), as the desktop mockup draws it: the thumbnail on the left, at most 360 px wide, and on the right the title (three lines at most,
 * balanced, as under 640 px, for the column is as narrow as a phone's), the line and the button, one under the other and centred against the thumbnail. The text is one
 * box of its own there and no box below it (`contents`), so that the card under 640 px is the stack that it was. The thumbnail gives way before the text does, so that the
 * text has 240 px at least where the card is narrowest.
 *
 * The card carries the palette of its VTuber as `--recap-*` on itself, as the small cards do, and the class `tl-card-big` chooses the roles (globals.css). The
 * button is the VTuber's ink with white on it, and in dark their light with their ink on it. It moves none of its colours and draws no ring of its own: the page
 * draws the ring of a focused control.
 *
 * Only a stream that is on air or to come has a big card, so a finished stream or a milestone is drawn as nothing. A picture that failed to load is remembered by
 * its address, so that the card, handed the next stream of the VTuber in its place, tries that stream's picture afresh.
 */
export default function BigStreamCard({ item, nowMs }: { item: TimelineItem; nowMs: number }) {
  if (item.kind !== "live" && item.kind !== "upcoming") return null;
  return <Card item={item} nowMs={nowMs} />;
}

function Card({ item, nowMs }: { item: StreamItem; nowMs: number }) {
  const { stream, channel } = item;
  const palette = useChannelPalette(stream.channelId);
  const [failed, setFailed] = useState<string | null>(null);
  const { line, button } = bigCardWords(item, nowMs);
  const picture = stream.thumbnail && stream.thumbnail !== failed ? stream.thumbnail : null;

  return (
    <article style={paletteVars(palette) as CSSProperties} className="tl-card tl-card-big p-2.5 sm:flex sm:items-center sm:gap-[18px] sm:p-3">
      <span className="relative block aspect-video overflow-hidden rounded-[14px] bg-recap-soft sm:min-w-0 sm:flex-[0_1_360px]">
        {picture ? (
          // This is the first thing that the page lists, near the top of it, so the picture is not asked for late. It is scaled a little, as a small card's
          // thumbnail is (StreamCard), so that the black bands of a letterboxed hqdefault.jpg leave no dark hairline at the box's top or bottom.
          <img src={picture} alt="" className="h-full w-full object-cover scale-[1.03]" onError={() => setFailed(picture)} />
        ) : (
          <ThumbnailFallback channel={channel} avatarSize={FALLBACK_AVATAR} />
        )}
        {item.kind === "live" && <LiveSticker />}
      </span>
      <div className="contents sm:flex sm:min-w-0 sm:flex-[1_0_240px] sm:flex-col sm:justify-center sm:gap-3 sm:p-1">
        <p className="tl-data tl-card-title mx-1 mt-2.5 line-clamp-2 text-balance text-[15px] leading-[1.45] sm:mx-0 sm:mt-0 sm:line-clamp-3 sm:text-[18px] sm:leading-[1.5]">
          {stream.title || "直播紀錄"}
        </p>
        <div className="mx-1 mt-2.5 mb-0.5 flex items-center gap-2.5 sm:mx-0 sm:mt-0 sm:mb-0 sm:flex-col sm:items-start sm:gap-3">
          {line && <NumberText text={line} className="min-w-0 flex-1 text-[13.5px] text-balance sm:flex-none sm:text-[14.5px]" />}
          {stream.url && (
            <a
              href={stream.url}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-auto inline-flex min-h-11 flex-none items-center gap-1.5 rounded-full bg-recap-ink px-4 text-[14px] text-white dark:bg-recap-light dark:text-recap-ink sm:ml-0 sm:px-5 sm:text-[15px]"
            >
              <Play size={14} fill="currentColor" strokeWidth={0} aria-hidden="true" className="flex-none" />
              {button}
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
