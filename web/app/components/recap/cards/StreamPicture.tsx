"use client";

import { useState } from "react";
import { PaletteAvatar } from "./PaletteAvatar";

/**
 * A stream's picture, for the cards that show a stream (the polaroids of the first and the last, the highlight's panel, the longest stream's
 * ticket): its thumbnail, which a YouTube stream has, and for one with none, Twitch's among them, the channel's avatar, a circle in the box. A
 * thumbnail that does not load gives way to the avatar, and an avatar that does not either to the channel's initial, so the box never shows a
 * broken image. The host of a thumbnail may refuse a page that sends a referrer, so none is sent. A page loads it late; an image of the card is
 * drawn from a stage off the screen, where a late picture is never asked for, so it is asked for at once there (`lazy={false}`).
 *
 * The avatar is the view's own, and not an address that the stream picked: the share panel fetches the avatar itself and puts what it got in the
 * view's `avatar`, as it does for the cover, since a picture of another host is not one that an image of the card can be sure to draw.
 *
 * The box is the card's: `className` is all of its classes and `testId` its name. It has to be `relative` and `overflow-hidden`, for the avatar
 * that stands in it (`avatarClassName` says where, and `initialSize` how large its initial is) and for the thumbnail that `object-cover` crops
 * into it; and it is for the eye alone, a title or a caption is the text of the stream. Its proportions are the card's too: a box 16:9 or wider
 * crops away the black bars over and under the picture of YouTube's 4:3 hqdefault.jpg, and a taller one shows them.
 */
export function StreamPicture({ thumbnail, avatar, name, lazy, testId, className, avatarClassName, initialSize }: {
  /** The address of the stream's thumbnail, or null for a stream that has none. */
  thumbnail: string | null;
  /** The channel's avatar and its name, which the avatar and then the initial are drawn from. */
  avatar: string | null;
  name: string;
  lazy: boolean;
  testId: string;
  className: string;
  avatarClassName: string;
  initialSize: string;
}) {
  // The address that failed, not a flag: a card that is given another picture tries it.
  const [failed, setFailed] = useState<string | null>(null);
  const shown = thumbnail && thumbnail !== failed ? thumbnail : null;
  return (
    <div data-testid={testId} aria-hidden="true" className={className}>
      {shown ? (
        <img
          src={shown}
          alt=""
          referrerPolicy="no-referrer"
          loading={lazy ? "lazy" : undefined}
          className="h-full w-full object-cover"
          onError={() => setFailed(shown)}
        />
      ) : (
        <PaletteAvatar src={avatar} name={name} lazy={lazy} className={`absolute rounded-full ${avatarClassName}`} initialSize={initialSize} />
      )}
    </div>
  );
}
