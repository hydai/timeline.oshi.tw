"use client";

import { useId, useState, type CSSProperties } from "react";
import { X } from "lucide-react";
import { bannerDismissKey, pickBannerFaces } from "@/lib/recap/entries";
import { DEFAULT_PALETTE } from "@/lib/recap/palette";
import { useChannelPalette } from "./LooksContext";
import NumberText from "./NumberText";
import { PaletteAvatar } from "./recap/cards/PaletteAvatar";
import { Sparkle } from "./recap/Sparkle";
import { paletteVars } from "./recap/surfaces";

// The banner on the home page (site redesign §8.5): a paper block in the recap's default pink, with three VTubers of the year standing at its right as small cards in
// their own colours, which leads to the hub. The timeline draws it inside its content, so it comes in the render that brings the content, and a reader who has closed
// it is known in that same render: it never shows and goes, and it never pushes the timeline down. A reader's closing is kept in the browser's storage, one key for each
// year (`bannerDismissKey`). The link is a plain <a>, so that the hub loads as a page of its own.
//
// The block's colours are `.tl-banner`'s, made of the roles that the section writes on itself (`paletteVars` of the default palette), and the faces' are `.tl-banner-face`'s,
// made of the roles of their VTubers: this file writes no colour, and only says where each thing lies. The faces are decoration for the eye, so a screen reader and a click
// pass through them, and the close button, which is last, lies over any of them. They are drawn once, when the banner comes into the page, from the VTubers that the year
// lists and the snapshot knows: a refresh of the page's data does not draw them again. What the data host answers replaces what the build knew, so a VTuber that the year no
// longer lists or that the snapshot no longer knows loses their face, the others keep theirs, and nobody is drawn in their place.
//
// The copy takes what the faces leave of the width. The stack is anchored to the right edge and is as wide as the faces that there are, so fewer faces leave the copy more
// room and none leaves it all, and the copy is held back from the stack by a padding of that width less 12 px (`COPY_ROOM` says why). The site keeps its Chinese phrases whole (`keep-all`), which leaves a
// row of ten characters no place to break, so the headline is two phrases with the one place between them where a row may break, and the description breaks after its
// marks. Both are balanced (`text-balance`) so that a character or two does not stand alone at the end of either, and break inside a phrase (`wrap-anywhere`) only on a
// screen too narrow to hold it. Under 360 px the stack is scaled to 0.8 and the copy is held back less. The close button is 44 by 44 in the corner, above the stack, and
// asks for no ring of its own: the page draws the ring of a focused control.

const COPY = {
  heading: ["你推這一年", "播了多久？"],
  text: "最常幾點開台、最長的一場有多長，點進去就知道。",
} as const;

/** A VTuber of the year as the banner draws their face: their picture, or the initial of their name where there is none, in the colours of their palette. */
export interface BannerFace {
  channelId: string;
  name: string;
  avatar: string | null;
}

/** How many faces the banner draws, when the year has that many to draw from. */
const FACES = 3;

/**
 * Where each face lies, from the top left corner of the stack, and how it is tilted: the places of the design's mockup, which lay the first at the left and 18 px down, the
 * second the highest, at the top, and the third the furthest right and the lowest, 32 px down. A face lies over the one before it. The faces that there are take the first places.
 */
const SLOTS = [
  "left-0 top-[18px] -rotate-12",
  "left-10 top-0 rotate-3",
  "left-[76px] top-8 rotate-[14deg]",
] as const;

/**
 * The width of the stack for each number of faces: it ends where the last face does, 2 px past the block's edge, as the last face of the mockup does. The room that the copy
 * keeps for it, as a padding at its right, is the stack's width less 12 px: the block's padding is 18 px, the stack lies 2 px past the edge, and that leaves a gap of 8 px
 * to the stack, which is as much as the first face's tilted corner reaches out of it. Under 360 px the stack is 0.8 of its width, and the room is that less 12 px.
 */
const STACK_WIDTH = ["", "w-[62px]", "w-[102px]", "w-[138px]"] as const;
const COPY_ROOM = [
  undefined,
  "pr-[50px] max-[359px]:pr-[38px]",
  "pr-[90px] max-[359px]:pr-[70px]",
  "pr-[126px] max-[359px]:pr-[99px]",
] as const;

/** One face: a small card in the colours of its VTuber, which the page's looks know by their channel (the neutral colours for one that they do not know). */
function Face({ face, slot }: { face: BannerFace; slot: string }) {
  const palette = useChannelPalette(face.channelId);
  return (
    <div className={`tl-banner-face absolute ${slot}`} style={paletteVars(palette) as CSSProperties}>
      <PaletteAvatar src={face.avatar} name={face.name} lazy={false} className="h-[52px] w-[52px] rounded-[8px]" initialSize="text-[20px]" />
    </div>
  );
}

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

/**
 * `choices` are the VTubers of the year that the snapshot knows, from which the banner draws its faces when it first renders. It reads them again whenever they change,
 * and leaves out the face of one who is no longer among them.
 */
export default function RecapBanner({ year, choices }: { year: number; choices: BannerFace[] }) {
  const [closed, setClosed] = useState(() => wasClosed(year));
  // The draw is the banner's own: it is made once, with the page, and what the page asks of the data host afterwards does not make it again. What is kept of it is who was
  // drawn. The faces are those of them whom `choices` lists now: the live index replaces what the build knew, and a VTuber who has withdrawn since, whom the page learns
  // of only when it answers, must not show from the stale list. Nobody takes their place, so the stack is as wide as the faces that are left, and none when all are gone.
  // The banner is drawn on the client only (the timeline's content is not in the exported HTML), so the draw does not differ between the server's render and the client's.
  const [drawn] = useState(() => pickBannerFaces(choices, FACES, Math.random).map((face) => face.channelId));
  const faces = drawn.flatMap((id) => {
    const choice = choices.find((candidate) => candidate.channelId === id);
    return choice ? [choice] : [];
  });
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
    <section
      aria-labelledby={labelId}
      className="tl-banner relative mb-4 p-[18px]"
      style={paletteVars(DEFAULT_PALETTE) as CSSProperties}
    >
      <div className={COPY_ROOM[faces.length]}>
        <p id={labelId} className="text-[14px] text-[var(--banner-label)]"><NumberText text={`${year} 直播回顧`} /></p>
        <h2 className="mt-1.5 text-[26px] leading-[1.25] text-balance wrap-anywhere">{COPY.heading[0]}<wbr />{COPY.heading[1]}</h2>
        <p className="mt-2 text-[14px] leading-[1.5] text-balance wrap-anywhere">{COPY.text}</p>
        <a
          href="/recap"
          aria-label={`去看看 ${year} 直播回顧`}
          className="mt-3.5 inline-flex min-h-11 items-center rounded-[22px] bg-[var(--banner-button-bg)] px-6 text-[15px] text-[var(--banner-button-fg)]"
        >
          去看看
        </a>
      </div>
      {faces.length > 0 && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[22px]">
          <div className={`absolute top-[46px] right-[-2px] h-[112px] origin-top-right max-[359px]:scale-[0.8] ${STACK_WIDTH[faces.length]}`}>
            <Sparkle size={16} color="gold" className="absolute left-[-8px] top-[-32px]" />
            {faces.map((face, at) => <Face key={face.channelId} face={face} slot={SLOTS[at]!} />)}
          </div>
        </div>
      )}
      <button
        type="button"
        aria-label="關閉回顧橫幅"
        onClick={close}
        className="absolute top-0.5 right-0.5 flex h-11 w-11 items-center justify-center rounded-full text-[var(--banner-fg)] hover:bg-[color-mix(in_srgb,var(--banner-fg)_10%,transparent)]"
      >
        <X size={18} strokeWidth={2.2} aria-hidden="true" />
      </button>
    </section>
  );
}
