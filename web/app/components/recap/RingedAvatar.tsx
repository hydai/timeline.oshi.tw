import ChannelAvatar from "@/app/components/ChannelAvatar";

/**
 * An avatar with the ring of the night look (UI §11): a faint white circle `ring` px wider than the picture on every side.
 *
 * The ring is a wider circle behind the picture and not a box-shadow. WebKit draws a whole share image at low resolution when
 * anything in it has a box-shadow, a ring included: the text of every image came out at about a third of Chromium's sharpness
 * (the review of Task 15, Ruling R40). The circle is filled with the same faint white, which the avatar covers where they overlap,
 * so it looks as the shadow did. A shadow takes no room, so the negative margin takes back the room that the padding gives the
 * circle: the avatar sits where it sat, and nothing around it moves. An `outline` would do as well, but Safari before 16.4 draws
 * one square around a rounded box.
 */
export function RingedAvatar({ src, name, size, ring, lazy }: {
  src: string | null;
  name: string;
  size: number;
  ring: number;
  lazy?: boolean;
}) {
  return (
    <span className="grid flex-none rounded-full bg-[rgba(255,255,255,0.10)]" style={{ padding: ring, margin: -ring }}>
      <ChannelAvatar src={src} name={name} size={size} lazy={lazy} />
    </span>
  );
}
