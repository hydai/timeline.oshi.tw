// The two layouts of the link previews (UI §8), drawn by `next/og`. Satori reads a subset of CSS: flex layout only, so every element
// says `display: flex` (but for the headline, which satori can cut off after two lines only as a block), and every length is a number
// of pixels. Both are the night look (UI §11): the background gradient and its nine stars, light text, and panels of translucent
// white, and no `backdrop-filter`.
//
// The summary's image is the landscape share image of the share panel, which is a frame of 400 × 210 CSS pixels exported at 3× (plan
// decision 2). Every length below is that frame's, and `u` triples it, so that the two are the same arrangement: the avatar on the
// left; on the right the name and period, the coverage, the hours and the pills; under both, the address and the footnote.
import type { ReactNode } from "react";
import { STARS } from "@/app/components/recap/NightBackground";
import { displayUrl } from "@/lib/recap/format";
import { GENERIC_PREVIEW_LINE } from "@/lib/recap/og";
import { landscapePills } from "@/lib/recap/share";
import type { SummaryView } from "@/lib/recap/views/labels";

/** The frame's CSS pixels to the image's. */
const u = (frameLength: number): number => frameLength * 3;

const FRAME_WIDTH = 400;
const PADDING = 14;
const AVATAR = 112;
const AVATAR_GAP = 16;
/** What the column of text on the right has of the image's width. */
const TEXT_WIDTH = u(FRAME_WIDTH - 2 * PADDING - AVATAR - AVATAR_GAP);

const NIGHT = "radial-gradient(circle at 85% 0%, rgba(236,72,153,0.30), transparent 50%), "
  + "radial-gradient(circle at 0% 100%, rgba(59,130,246,0.32), transparent 55%), "
  + "linear-gradient(170deg, #0B0818 0%, #151233 55%, #1E1B4B 100%)";
/** The night's two accents: the colour of the big number and of the avatar that has no picture. */
const ACCENT = "linear-gradient(135deg, #F9A8D4, #93C5FD)";
/** DM Sans for Latin letters and digits, then the Chinese and Japanese Noto Sans that `ogFonts` loads (UI §11.4). */
const FONT_FAMILY = "DM Sans, Noto Sans TC, Noto Sans JP";

/** The night, with its stars. Everything an image draws goes inside it, one column from the top. */
function Night({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        display: "flex", flexDirection: "column", position: "relative", width: "100%", height: "100%", padding: u(PADDING),
        backgroundImage: NIGHT, color: "#F8FAFC", fontFamily: FONT_FAMILY,
      }}
    >
      {STARS.map((star) => (
        <div
          key={`${star.left}-${star.top}`}
          style={{
            display: "flex", position: "absolute", left: star.left, top: star.top, width: u(star.size), height: u(star.size),
            borderRadius: u(star.size), backgroundColor: "#FFFFFF", opacity: star.opacity,
          }}
        />
      ))}
      {children}
    </div>
  );
}

/** A panel's pill (UI §11.1): translucent white with a fine border, the light secondary text inside it. */
function Pill({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        display: "flex", padding: `${u(2)}px ${u(9)}px`, borderRadius: u(28), fontSize: u(11), fontWeight: 700, color: "#E2E8F0",
        backgroundColor: "rgba(255,255,255,0.06)", border: `${u(1)}px solid rgba(255,255,255,0.12)`,
      }}
    >
      {children}
    </div>
  );
}

/** The channel's picture as a circle, or, when there is none to draw, its initial on the gradient: the way `ChannelAvatar` falls back. */
function Avatar({ src, name, size }: { src: string | null; name: string; size: number }) {
  if (src) {
    return <img src={src} alt="" width={size} height={size} style={{ width: size, height: size, borderRadius: size, objectFit: "cover" }} />;
  }
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase("zh-TW") ?? "V";
  return (
    <div
      style={{
        display: "flex", alignItems: "center", justifyContent: "center", width: size, height: size, borderRadius: size,
        backgroundImage: ACCENT, color: "#FFFFFF", fontSize: Math.round(size * 0.42), fontWeight: 900,
      }}
    >
      {initial}
    </div>
  );
}

/**
 * What a text takes of a line, in ems of its font: Chinese and Japanese characters are square, DM Sans's letters and digits are about
 * 0.6 of that, and a space is about a third. A little more than the text really takes, so that a guess that it fits is right.
 */
function emWidth(text: string): number {
  let width = 0;
  for (const char of text) width += char === " " ? 0.3 : char.codePointAt(0)! > 0x2e7f ? 1 : 0.6;
  return width;
}

/** Two lines hold a little less than twice a line, since a word that does not fit moves down whole. */
const TWO_LINES = 1.8;

/**
 * The size, in the frame's pixels, a headline is set in (UI §12: a name wraps to two lines at most): 22 while it goes on one line, 18 when
 * it takes two, and 14 for the longest names, which do not go in two at 18. Two lines of any of them leave room for all that is under them.
 */
function headlineSize(headline: string): number {
  const ems = emWidth(headline);
  if (ems * u(22) <= TEXT_WIDTH) return 22;
  return ems * u(18) <= TWO_LINES * TEXT_WIDTH ? 18 : 14;
}

/**
 * A channel's year (UI §8): the avatar, who and which year, the coverage, the hours, the pills, the address and the footnote. Every
 * string is the summary view's. `avatar` is the picture as a data URL, or null for the initial. A headline that does not go on a line at
 * full size is set smaller and wraps, and one that is still too long is cut off after two lines, with an ellipsis, rather than let a
 * third push the rest off the image.
 */
export function OgSummary({ view, avatar }: { view: SummaryView; avatar: string | null }) {
  return (
    <Night>
      <div style={{ display: "flex", flex: 1, alignItems: "center" }}>
        <Avatar src={avatar} name={view.name} size={u(AVATAR)} />
        <div style={{ display: "flex", flexDirection: "column", flex: 1, marginLeft: u(AVATAR_GAP) }}>
          {/* Satori clamps the lines of a block, and not of a flex box. */}
          <div style={{ display: "block", fontSize: u(headlineSize(view.headline)), fontWeight: 900, lineHeight: 1.15, lineClamp: 2 }}>{view.headline}</div>
          <div style={{ display: "flex", marginTop: u(3), fontSize: u(11), color: "#CBD5E1" }}>{view.coverage}</div>
          <div style={{ display: "flex", alignItems: "baseline", marginTop: u(6) }}>
            <div
              style={{
                display: "flex", fontSize: u(40), fontWeight: 900, lineHeight: 1, color: "transparent",
                backgroundImage: ACCENT, backgroundClip: "text",
              }}
            >
              {view.hours}
            </div>
            <div style={{ display: "flex", marginLeft: u(4), fontSize: u(16), fontWeight: 700 }}>小時</div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: u(5), marginTop: u(6) }}>
            {landscapePills(view).map((pill) => <Pill key={pill}>{pill}</Pill>)}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", columnGap: u(8), marginTop: u(8), fontSize: u(10) }}>
        <div style={{ display: "flex", color: "#CBD5E1" }}>{view.url}</div>
        <div style={{ display: "flex", color: "#A5B4CB" }}>{view.footnote}</div>
      </div>
    </Night>
  );
}

/** What `/recap`, `/recap/about` and a page whose recap is not published show (UI §8): the year, a question, the coverage when there is wording for it, and the address. No numbers of anyone's. */
export function OgGeneric({ year, coverage }: { year: number; coverage: string | null }) {
  return (
    <Night>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center" }}>
        <div
          style={{
            display: "flex", alignSelf: "flex-start", fontSize: u(44), fontWeight: 900, lineHeight: 1.2, color: "transparent",
            backgroundImage: ACCENT, backgroundClip: "text",
          }}
        >
          {`${year} 直播回顧`}
        </div>
        <div style={{ display: "flex", marginTop: u(8), fontSize: u(18), fontWeight: 700, color: "#E2E8F0" }}>{GENERIC_PREVIEW_LINE}</div>
        {coverage ? <div style={{ display: "flex", marginTop: u(14) }}><Pill>{coverage}</Pill></div> : null}
      </div>
      <div style={{ display: "flex", fontSize: u(11), color: "#CBD5E1" }}>{displayUrl("/recap")}</div>
    </Night>
  );
}
