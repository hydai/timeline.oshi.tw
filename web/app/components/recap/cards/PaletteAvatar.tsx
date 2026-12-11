"use client";

import { useState } from "react";

/**
 * The avatar of a redrawn card (spec §7.2, §7.3): the VTuber's picture cropped to fill its box, or, where there is none or it does not
 * load, the channel's initial. YouTube's avatars fail often enough that every place that shows one needs a fallback (ChannelAvatar says the
 * same), and a share image draws it when the panel could not fetch the picture.
 *
 * A redrawn card paints with the palette's roles only (spec §6), so the initial is `strong` on `soft`, a pair that every palette keeps at
 * 4.5:1, and in the font's one weight. It is not the site's brand gradient with a white bold initial, which is what ChannelAvatar draws and
 * what the rest of the site keeps. The cover's photo card and the tease's sticker are this component, and so will the 收藏卡 be.
 *
 * The box is the card's: `className` is its shape and its size (a portrait with rounded corners, a circle with a border), and
 * `initialSize` the size of the initial in it. The picture loads late, when it comes near the screen; a card that draws a share image, on a
 * stage outside the screen, passes `lazy={false}`: a late picture is never asked for there, and its capture would find an empty box.
 */
export function PaletteAvatar({ src, name, lazy, className, initialSize }: {
  src: string | null;
  name: string;
  lazy: boolean;
  className: string;
  initialSize: string;
}) {
  const [failed, setFailed] = useState(false);
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase("zh-TW") ?? "V";
  return (
    <div data-testid="palette-avatar" aria-hidden="true" className={`overflow-hidden bg-recap-soft ${className}`}>
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading={lazy ? "lazy" : undefined}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className={`grid h-full w-full place-items-center text-recap-strong ${initialSize}`}>{initial}</span>
      )}
    </div>
  );
}
