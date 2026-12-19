"use client";
import { useState, type CSSProperties } from "react";
import { Users } from "lucide-react";
import type { SnapshotChannel, SnapshotStream } from "@/lib/types";
import { formatClock, formatRelativeTime, taipeiDayKey } from "@/lib/time";
import { liveCardTime } from "@/lib/live-time";
import ChannelAvatar from "./ChannelAvatar";
import { useChannelPalette } from "./LooksContext";
import NumberText from "./NumberText";
import { paletteVars } from "./recap/surfaces";

type Kind = "live" | "upcoming" | "recent";

/** The page that a card is on: the home page names the VTuber on each card, and a VTuber's page, which is about one of them, names the platform. */
export type CardPage = "home" | "vtuber";

/** The class of each kind of card, which says which roles of its VTuber's palette it takes (globals.css). */
const KIND_CLASS: Record<Kind, string> = { live: "tl-card-live", upcoming: "tl-card-ahead", recent: "tl-card-past" };

/**
 * The words at the right of the card's second row. A live stream says how long it has run, and an upcoming one when it starts, or nothing when the rail
 * has put it among the streams with no time: a start that is not announced is not one to count down to. A stream that is over says how long ago it ended.
 */
function timeLabel(kind: Kind, s: SnapshotStream, nowMs: number, undated: boolean): string {
  if (kind === "live") return liveCardTime(s.actualStart, nowMs);
  if (kind === "upcoming") {
    if (undated) return "";
    return s.scheduledStart ? formatRelativeTime(s.scheduledStart, nowMs) : "即將開始";
  }
  const end = s.actualEnd ?? s.estimatedEnd;
  return end ? `${s.estimatedEnd ? "約 " : ""}${formatRelativeTime(end, nowMs)}` : "";
}

/**
 * What the LIVE of a stream that is on air looks like, wherever it stands: its VTuber's base, with its text on it (the colour of text on the base), and a dot that
 * pulses where motion is welcome. The text is the smallest that the page sets, as the least size says. It is no tilt: it stays put.
 */
const LIVE_TAG = "tl-num-big inline-flex items-center gap-1 rounded-full bg-recap-base px-[7px] py-0.5 text-[11px] leading-[1.2] tracking-[0.5px] text-recap-on-base";

/** The LIVE and its dot, with the classes of the place that it stands in after its look (`LIVE_TAG`): the one place that writes them, so that the two LIVEs below are the same sticker. */
function LiveLabel({ place }: { place: string }) {
  return (
    <span className={`${LIVE_TAG} ${place}`}>
      <span aria-hidden="true" className="h-[5px] w-[5px] flex-none rounded-full bg-recap-on-base motion-safe:animate-pulse" />
      LIVE
    </span>
  );
}

/**
 * The sticker on the thumbnail of a stream that is on air. It is in the top-left corner of the box that holds it, whatever its size, and the big card of a VTuber's
 * page draws it on its own thumbnail as well.
 */
export function LiveSticker() {
  return <LiveLabel place="absolute left-1.5 top-1.5 sm:left-[7px] sm:top-[7px] sm:px-2" />;
}

/**
 * The same sticker in the line of a row, where there is no thumbnail to lay it over (the picker's list, picker redesign §5.9): it takes its place in the flow, and keeps its size in a line that is
 * cut short (`flex-none`). Its colours are those of the VTuber that the row carries as `--recap-*`, as the card's are.
 */
export function LiveTag() {
  return <LiveLabel place="flex-none" />;
}

/**
 * What stands in a thumbnail that a stream has none of, or whose picture did not load: the soft of its VTuber with dots, and their avatar in the middle on
 * a ring. It fills the box that holds it, whatever its size, and takes the colours of the card that it is in, so a bigger box may ask for a bigger avatar.
 */
export function ThumbnailFallback({ channel, avatarSize = 34 }: { channel: SnapshotChannel; avatarSize?: number }) {
  return (
    <span className="tl-thumb-blank grid h-full w-full place-items-center">
      <ChannelAvatar src={channel.avatar} name={channel.name} size={avatarSize} className="tl-avatar-ring" />
    </span>
  );
}

function Thumbnail({ src, live, channel }: { src: string | null; live: boolean; channel: SnapshotChannel }) {
  const [failed, setFailed] = useState(false);

  return (
    <span className="relative block h-[59px] w-[104px] flex-none overflow-hidden rounded-[10px] bg-recap-soft sm:h-[99px] sm:w-[176px] sm:rounded-xl">
      {src && !failed ? (
        // YouTube's hqdefault.jpg is 4:3, with a black band over and under a 16:9 video's picture. `object-cover` crops nearly all of them away, but the row at the
        // box's edge still takes some of their black, a dark hairline along the top or the bottom. Scaled by 1.03 the picture showed none in Chromium or WebKit
        // (cards.test.tsx says how it was tried); the box cuts what the scale adds, at its rounded corners too.
        <img src={src} alt="" loading="lazy" className="h-full w-full object-cover scale-[1.03]" onError={() => setFailed(true)} />
      ) : (
        <ThumbnailFallback channel={channel} />
      )}
      {live && <LiveSticker />}
    </span>
  );
}

/**
 * The name of a category, with a number at the end of it kept with the word before it: the 「Fighter 6」 of 「Street Fighter 6」. A line may break after 「Street」 and not between 「Fighter」 and 「6」, which
 * would leave the number alone on a line. The pair is a `whitespace-pre` span with the plain space of the text inside it, as `NumberText` holds a number and its unit, so that the text is the name as it
 * was written and holds no no-break space. A name that does not end in a number, and one that is only a number, are set as they are.
 */
function CategoryName({ name }: { name: string }) {
  const [, before, held] = /^(.*\s)?(\S+\s+\d+)$/.exec(name) ?? [];
  if (!held) return name;
  return <>{before}<span className="whitespace-pre">{held}</span></>;
}

/**
 * The line that a Twitch stream has under its row, as the mockups write it: 「Twitch · Just Chatting」, a plain line in the card's own text colour and the
 * size of the row's words, and 「Twitch」 alone where there is no category. A stream that is over adds 「直播紀錄 · 無重播」 after it. On a VTuber's page
 * the row already says Twitch, so the line leaves the word out and is the category alone, and there is no line where there is neither.
 */
function TwitchLine({ stream, kind, page }: { stream: SnapshotStream; kind: Kind; page: CardPage }) {
  const named = page === "home";
  const { categoryName } = stream;
  if (!named && !categoryName && kind !== "recent") return null;
  return (
    <span className="flex flex-wrap gap-x-2 gap-y-0.5 text-xs sm:text-[13.5px]">
      {(named || categoryName) && (
        <span>
          {named && "Twitch"}
          {named && categoryName && " · "}
          {categoryName && <span className="tl-data"><CategoryName name={categoryName} /></span>}
        </span>
      )}
      {kind === "recent" && <span>直播紀錄 · 無重播</span>}
    </span>
  );
}

/**
 * A stream of the timeline (site redesign §7.7): its thumbnail at the left, its title at the right, and under the title a row with who, or the platform, and
 * when, and for a Twitch stream the line that says so. The card takes the colours of its VTuber, which it carries as `--recap-*` on itself, and the class of
 * its kind chooses the roles (globals.css), so a card has the colours of its VTuber on whichever page it is. `page` says which page that is. `undated` is the
 * rail's word for a stream whose start is not known: it has no time to tell.
 */
export default function StreamCard({ kind, stream, channel, nowMs, page, undated = false }: {
  kind: Kind; stream: SnapshotStream; channel: SnapshotChannel; nowMs: number; page: CardPage; undated?: boolean;
}) {
  const palette = useChannelPalette(stream.channelId);
  const time = timeLabel(kind, stream, nowMs, undated);
  const twitch = stream.platform === "twitch";
  const Wrapper = stream.url ? "a" : "article";

  return (
    <Wrapper
      {...(stream.url ? { href: stream.url, target: "_blank", rel: "noopener noreferrer" } : {})}
      data-page={page}
      style={paletteVars(palette) as CSSProperties}
      className={`tl-card ${KIND_CLASS[kind]} tl-card-lift flex gap-2.5 p-[9px] sm:gap-4 sm:p-2.5`}
    >
      <Thumbnail src={stream.thumbnail} live={kind === "live"} channel={channel} />

      <div className="flex min-w-0 flex-1 flex-col gap-[5px] sm:justify-center sm:gap-2">
        {/* The title is balanced (`text-balance`) at every width, so that its lines are as even as they can be and a character or two does not stand alone on the last. The class is the title's own:
            `.tl-card-title` is the card's colour role, and the time of a live card has it too. */}
        <span className="tl-data tl-card-title line-clamp-2 text-balance text-[13.5px] leading-[1.4] sm:text-[15.5px] sm:leading-[1.45]">
          {stream.title || "直播紀錄"}
        </span>
        {/* The time is at the right of the row, and it takes a line of its own, at the right still, where it does not fit beside the name: a time such as
            「已播 6 小時 19 分」 is wider than the room that a narrow screen leaves, and the name is what the row is for. */}
        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs sm:gap-x-2 sm:text-[13.5px]">
          <span className="flex min-w-0 flex-auto items-center gap-1.5 sm:gap-2">
            {page === "home" && <ChannelAvatar src={channel.avatar} name={channel.name} size={20} className="tl-avatar-ring" />}
            {page === "home" ? (
              // The name is whole. An ellipsis would show the first words of a name such as 「測試用名字 / A Very Long Test Name」 and lose the rest, so the name wraps where it has a space or a slash, in two lines
              // or more, and is balanced (`text-balance`) so that a character or two does not stand alone on its last line; a word wider than the room breaks inside (`wrap-anywhere`) and does not run out of the
              // card. The avatar stays at the middle of the lines. The picker's button, which is in the bar that sticks to the top of the page, keeps its ellipsis, since a second line would make the bar taller.
              <span className="min-w-0 text-balance wrap-anywhere">{channel.name}</span>
            ) : (
              <span className="truncate">{twitch ? "Twitch" : "YouTube"}</span>
            )}
            {channel.group && (
              <span className="hidden flex-none rounded-full border border-[var(--card-border)] px-2 py-px text-[11px] sm:inline">
                {channel.group}
              </span>
            )}
          </span>
          {/* Rendered once, in the row: a second copy elsewhere on the card would be read out twice by a screen reader. */}
          {time && <NumberText text={time} className={kind === "live" ? "ml-auto flex-none tl-card-title" : "ml-auto flex-none"} />}
        </span>
        {twitch && <TwitchLine stream={stream} kind={kind} page={page} />}
        {twitch && kind === "recent" && stream.actualStart && (
          // The line is wider than the room that a phone leaves a card, and a browser breaks it wherever its characters allow, between the clock and the full-width 「（」 as well,
          // which left 「（台北）」 alone on a line. The clock and the zone are one element that does not wrap, so the line breaks at the space before the clock. The element is
          // `pre` as the ones of NumberText are (WebKit measures a `nowrap` one narrower by the spaces in it; this one has none, and the page has the one rule).
          <span className="text-[11px] sm:text-xs">
            <NumberText text={`開台 ${taipeiDayKey(stream.actualStart)}`} />{" "}
            <NumberText text={`${formatClock(stream.actualStart)}（台北）`} className="whitespace-pre" />
          </span>
        )}
        {twitch && kind === "recent" && !stream.url && stream.channelUrl && (
          // A target of 44 by 44 px, made as the type tab's is. The link's own box is its line of words, so the page's ring is round the words, and crosses neither the line above
          // nor the edge of the card; the 44 px are the pseudo-element, which is as wide as the link (44 px at least) and centred on the words.
          <a
            href={stream.channelUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="relative min-w-11 w-fit text-[11px] underline underline-offset-2 sm:text-xs after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2"
          >
            前往 Twitch 頻道
          </a>
        )}
      </div>

      {kind === "live" && stream.concurrentViewers != null && (
        <div className="hidden w-[104px] flex-none flex-col items-end justify-center sm:flex">
          <span className="flex items-center gap-1 text-[13.5px]">
            <Users size={12} aria-hidden /> <span className="tl-num">{stream.concurrentViewers.toLocaleString()}</span>
          </span>
        </div>
      )}
    </Wrapper>
  );
}
