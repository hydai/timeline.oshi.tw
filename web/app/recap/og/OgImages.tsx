// The two layouts of the link previews (UI §8), drawn by `next/og`. Satori reads a subset of CSS: flex layout only, so every element
// that holds more than a text says `display: flex` (but for a name that is cut off, which satori can clamp only as a block), and every
// length is a number of pixels.
//
// The generic image is the night look (UI §11): the background gradient and its nine stars, light text, and panels of translucent white,
// and no `backdrop-filter`. A channel's image is its collector's card (spec §11): the landscape share image of the share panel,
// ShareFrame's Landscape, which is a frame of 400 × 210 CSS pixels exported at 3× (plan decision 2). Every length below is a frame's, and
// `u` triples it, so that the two are the same arrangement: on the card's light paper, the avatar, the name and the title on the left, and
// on the right the period, the hours, the other numbers, the address and the note.
import type { ReactNode } from "react";
import { isWide, nameTier, widthEm } from "@/app/components/recap/cards/nameWidth";
import { STARS } from "@/app/components/recap/NightBackground";
import { glueUnits, ZERO_WIDTH_NO_BREAK_SPACE } from "@/app/components/recap/NoBreakUnits";
import { paletteVars } from "@/app/components/recap/surfaces";
import { displayUrl } from "@/lib/recap/format";
import { GENERIC_PREVIEW_LINE } from "@/lib/recap/og";
import type { Palette } from "@/lib/recap/palette";
import type { SummaryView } from "@/lib/recap/views/labels";

/** The frame's CSS pixels to the image's. */
const u = (frameLength: number): number => frameLength * 3;

const PADDING = 14;

const NIGHT = "radial-gradient(circle at 85% 0%, rgba(236,72,153,0.30), transparent 50%), "
  + "radial-gradient(circle at 0% 100%, rgba(59,130,246,0.32), transparent 55%), "
  + "linear-gradient(170deg, #0B0818 0%, #151233 55%, #1E1B4B 100%)";
/** The night's two accents: the colour of the generic image's title. */
const ACCENT = "linear-gradient(135deg, #F9A8D4, #93C5FD)";
/** DM Sans for Latin letters and digits, then the Chinese and Japanese Noto Sans that `ogFonts` loads (UI §11.4): the generic image's fonts. */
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

/** The words of a channel's image, in Huninn as the card sets them, then the Chinese and Japanese Noto Sans for a character Huninn lacks. */
const TEXT_FONT = "Huninn, Noto Sans TC, Noto Sans JP";
/** Its numbers, in Nunito as the card's `.recap-num` sets them, with the words' fonts after it for the unit that a number holds (SHARE_NUMBER_FONT). */
const NUMBER_FONT = `Nunito, ${TEXT_FONT}`;

/** The landscape's column of who it is (`w-[124px]`), the avatar at its head (96 px) and the gap between it and the column of numbers (`gap-4`). */
const IDENTITY_WIDTH = 124;
const AVATAR = 96;
const COLUMN_GAP = 16;
/** The column of numbers, which takes what the other leaves of the frame's 400 px. */
const NUMBERS_WIDTH = 400 - 2 * PADDING - IDENTITY_WIDTH - COLUMN_GAP;
/** The sizes of the two texts whose words are held whole (`break-keep`): the name and the note. */
const NAME_SIZE = 14;
const NOTE_SIZE = 10;
/** A pill's radius (`rounded-full`), which satori brings down to half its height. */
const PILL_RADIUS = 9999;

/**
 * How far a line's box goes below its baseline: the leading is shared above and below the font's ascent and descent (CSS 2 §10.8.1), as satori
 * shares it. The metrics are hhea's, in ems, in Nunito and Huninn as Google Fonts serves them.
 */
const depthOf = (size: number, lineHeight: number, { ascent, descent }: { ascent: number; descent: number }): number =>
  (size * (lineHeight - ascent + descent)) / 2;
const NUNITO = { ascent: 1.011, descent: 0.353 };
const HUNINN = { ascent: 0.94, descent: 0.18 };
/**
 * The hours' unit stands on the number's baseline, as the frame's `items-baseline` stands it. Satori gives a text no baseline of its own (no
 * baseline function in its source), so a row aligned on baselines lines up the bottoms of its texts, and 「小時」 stood 17 px below the number's
 * line: the row lines up the bottoms, and lifts the unit by how much deeper the number's box goes.
 */
const UNIT_LIFT = depthOf(u(44), 1, NUNITO) - depthOf(u(16), 1, HUNINN);

/**
 * The colours of a channel's image: the light surface's (globals.css: `.recap-surface-light`), its dots and its ink, and the roles it draws the
 * avatar, the title and the numbers in, each as the CSS variable of the page has it (`paletteVars`), since satori is given the values themselves.
 */
function coloursOf(palette: Palette) {
  const vars = paletteVars(palette);
  return {
    paper: vars["--recap-light"], dots: vars["--recap-light-dots"], ink: vars["--recap-ink"], soft: vars["--recap-soft"], strong: vars["--recap-strong"],
    base: vars["--recap-base"], onBase: vars["--recap-on-base"],
  };
}

/**
 * The light paper's dots (globals.css: a dot 3 px across every 18 px), 9 px across every 54 px at 3×. Satori reads a colour stop in px as a share
 * of the element's width, and not of the gradient's radius, and draws no dot from the page's `1.5px, transparent 1.6px`; so the circle is given
 * its radius, 4.8 px, and the stops are shares of it: the dot is solid to 4.5 px. It ends in its own colour at no opacity, which is what
 * `transparent` comes to in a browser, which mixes the stops premultiplied; satori mixes them as they are, and `transparent`, black at no
 * opacity, darkened the dot's rim.
 */
const paperDots = (dots: string): string => `radial-gradient(circle 4.8px, ${dots} 93.75%, ${dots}00 100%)`;

/** A character as the eye sees one whose base is a letter or a digit of any script, with the marks on it: what `word-break: keep-all` keeps together (CSS Text 3). */
const LETTER = /^[\p{L}\p{N}]/u;

/**
 * The words of `text` and what lies between them, in order, each as its characters as the eye sees them (a letter with the marks on it is one). A word
 * is a run of letters and digits, which is what keep-all keeps together: a space ends one, and so does a 「・」 or a 「、」, after which a line may break.
 * Satori runs on the server, which has Intl.Segmenter.
 */
function wordsOf(text: string): Array<{ word: boolean; characters: string[] }> {
  const pieces: Array<{ word: boolean; characters: string[] }> = [];
  for (const { segment } of new Intl.Segmenter("zh-Hant", { granularity: "grapheme" }).segment(text)) {
    const word = LETTER.test(segment);
    const last = pieces.at(-1);
    if (word && last?.word) last.characters.push(segment);
    else pieces.push({ word, characters: [segment] });
  }
  return pieces;
}

/** How wide the widest word of `text` is, in em of Huninn (widthEm). */
const widestWordEm = (text: string): number =>
  Math.max(0, ...wordsOf(text).filter(({ word }) => word).map(({ characters }) => widthEm(characters.join(""))));

/**
 * `text` with its words held whole, as the frame's `break-keep` holds them: satori breaks a line between any two CJK characters (the Unicode line
 * breaking rules), so a zero width no-break space, which it draws as nothing, goes between two characters of a word of which one is CJK, and never
 * between a letter and a mark on it. A word (wordsOf) is measured in Huninn's advances (widthEm). A word that a line of `lineEm` cannot hold is left
 * as it is, to break where it has to, as the frame's `wrap-anywhere` breaks it: satori's `break-word` lost the end of a held word that it broke
 * (「にじさんじ所属星野」, the visual check).
 */
function keepWords(text: string, lineEm: number): string {
  return wordsOf(text).map(({ word, characters }) => {
    if (!word || widthEm(characters.join("")) > lineEm) return characters.join("");
    return characters.map((character, index) => {
      const next = characters[index + 1];
      const held = next !== undefined && (isWide(character) || isWide(next));
      return held ? `${character}${ZERO_WIDTH_NO_BREAK_SPACE}` : character;
    }).join("");
  }).join("");
}

/**
 * A text with its numbers held to their units (glueUnits): by a no-break space at the space between them, and by the zero width no-break space
 * between the two characters of 「小時」 and 「週年」 and after a number with no space, since satori draws the share image's word joiner as a gap as
 * wide as a space.
 */
const held = (text: string): string => glueUnits(text, { joiner: ZERO_WIDTH_NO_BREAK_SPACE });

/**
 * A note held phrase by phrase, as the frame holds it (NoBreakUnits with `phrases`): the spaces inside a phrase are no-break spaces, and the plain space after
 * each dot is the one place where a line of it breaks, so that a line may end with a dot and never starts with one. It runs on the output of `keepWords`, which
 * holds the characters of each word, since satori breaks a line between any two CJK characters and a phrase of no-break spaces alone would still break inside
 * its words.
 */
const heldPhrases = (text: string): string => glueUnits(text, { joiner: ZERO_WIDTH_NO_BREAK_SPACE, phrases: true });

/**
 * The avatar (PaletteAvatar, 96 px in a circle): the picture cropped to fill it, a little above its middle, as the frame crops it
 * (`object-[50%_40%]`), or, where there is none to draw (`avatarDataUrl` gives null for a WebP as for no avatar), the initial of the name in the
 * palette's colours, strong on soft, as the cards draw it, and not the site's brand gradient.
 */
function Avatar({ src, name, colours }: { src: string | null; name: string; colours: ReturnType<typeof coloursOf> }) {
  const size = u(AVATAR);
  return (
    <div
      style={{
        display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, width: size, height: size, borderRadius: size / 2,
        overflow: "hidden", backgroundColor: colours.soft, color: colours.strong, fontSize: u(40),
      }}
    >
      {src
        ? <img src={src} alt="" width={size} height={size} style={{ width: size, height: size, objectFit: "cover", objectPosition: "50% 40%" }} />
        : (Array.from(name.trim())[0]?.toLocaleUpperCase("zh-TW") ?? "V")}
    </div>
  );
}

/**
 * The name (14 px, the frame's HEADLINE), two lines at most and never cut up to the longest that is published: it breaks between its words,
 * balanced, in the column's 124 px. Only a name beyond that is cut after two lines (nameTier), with the 「…」 of a clamp, which satori puts on a
 * block of nothing but text. The clamp is not balanced as well: satori balances a text in the lines its clamp has already cut, and cut off the
 * end of a headline that fitted in two (the review of the whole branch).
 *
 * Satori balances by laying the text out at narrower and narrower widths (its source). `break-word` splits for good into characters a word wider
 * than one of them, so a balanced name could end a line inside a word, and ended 「星見ミナ 3」 without its unit (the visual check); and it moves
 * only the lines of a text of two or more to the middle, so a name of one line that it balanced stood right of the middle. So a name that fits
 * its line by Huninn's advances (widthEm) is not balanced, a name of two lines is balanced and keeps its words whole, and a name with a word that
 * no line holds is broken where its line ends (`break-word`) and not balanced, as the frame breaks it: 「にじさんじ所属星」, then 「野ユメカ」.
 */
function Name({ name }: { name: string }) {
  const lineEm = IDENTITY_WIDTH / NAME_SIZE;
  const type = { width: "100%", fontSize: u(NAME_SIZE), lineHeight: 1.25 } as const;
  const text = held(keepWords(name, lineEm));
  if (nameTier(name) === "beyond") return <div style={{ ...type, display: "block", lineClamp: 2, wordBreak: "break-word" }}>{text}</div>;
  const wrap = widestWordEm(name) > lineEm ? { wordBreak: "break-word" as const }
    : widthEm(name) > lineEm ? { textWrap: "balance" as const } : {};
  return <div style={{ ...type, display: "flex", justifyContent: "center", ...wrap }}>{text}</div>;
}

/**
 * A channel's year (spec §11): its collector's card as ShareFrame's Landscape draws it, at 3×, in the channel's palette, and every string the
 * summary view's. On the left, the avatar, the name and the title of the year in the palette's base, with the 歌回系 sticker tilted on the
 * avatar's bottom-right for a year of the karaoke flavour; a year with no title has no line for it. On the right, the period, the hours in the
 * strong colour, the other two numbers on a line, the address and the note on the numbers. `avatar` is the picture as a data URL, or null for the
 * initial. The words are Huninn's one weight and the numbers Nunito's 800 and 900; nothing has a shadow, and no text is a gradient.
 */
export function OgSummary({ view, avatar, palette }: { view: SummaryView; avatar: string | null; palette: Palette }) {
  const colours = coloursOf(palette);
  const [hours] = view.stats;
  const sticker = view.title?.sticker;
  return (
    <div
      style={{
        display: "flex", alignItems: "center", gap: u(COLUMN_GAP), width: "100%", height: "100%", padding: u(PADDING),
        backgroundColor: colours.paper, backgroundImage: paperDots(colours.dots), backgroundSize: `${u(18)}px ${u(18)}px`,
        color: colours.ink, fontFamily: TEXT_FONT,
      }}
    >
      <div
        style={{
          display: "flex", flexDirection: "column", alignItems: "center", gap: u(6), position: "relative", width: u(IDENTITY_WIDTH), flexShrink: 0,
          textAlign: "center",
        }}
      >
        <Avatar src={avatar} name={view.name} colours={colours} />
        <Name name={view.name} />
        {view.title !== null && (
          <div
            style={{
              display: "flex", maxWidth: "100%", padding: `${u(2)}px ${u(10)}px`, borderRadius: PILL_RADIUS, backgroundColor: colours.base,
              color: colours.onBase, fontSize: u(12), lineHeight: 1.3, whiteSpace: "nowrap",
            }}
          >
            {view.title.name}
          </div>
        )}
        {sticker !== undefined && (
          <div
            style={{
              display: "flex", position: "absolute", top: u(70), right: 0, transform: "rotate(6deg)", padding: `${u(2)}px ${u(8)}px`,
              borderRadius: PILL_RADIUS, backgroundColor: "#FDE68A", color: colours.ink, fontSize: u(11), lineHeight: 1.3, whiteSpace: "nowrap",
            }}
          >
            {sticker}
          </div>
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, gap: u(6) }}>
        <div
          style={{
            display: "flex", fontFamily: NUMBER_FONT, fontWeight: 800, fontSize: u(13), lineHeight: 1.3, letterSpacing: u(13) * 0.04,
            whiteSpace: "nowrap", color: colours.strong,
          }}
        >
          {held(view.period)}
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: u(4) }}>
          <div style={{ display: "flex", fontFamily: NUMBER_FONT, fontWeight: 900, fontSize: u(44), lineHeight: 1, color: colours.strong }}>{hours?.value}</div>
          <div style={{ display: "flex", marginBottom: UNIT_LIFT, fontSize: u(16), lineHeight: 1, whiteSpace: "nowrap" }}>{hours?.label}</div>
        </div>
        <div style={{ display: "flex", fontSize: u(13), lineHeight: 1.4, textWrap: "balance" }}>{held(view.more)}</div>
        <div style={{ display: "flex", marginTop: u(4), fontSize: u(10), lineHeight: 1.3, wordBreak: "break-word" }}>{view.url}</div>
        <div style={{ display: "flex", fontSize: u(NOTE_SIZE), lineHeight: 1.3, textWrap: "balance" }}>
          {heldPhrases(keepWords(view.note, NUMBERS_WIDTH / NOTE_SIZE))}
        </div>
      </div>
    </div>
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
