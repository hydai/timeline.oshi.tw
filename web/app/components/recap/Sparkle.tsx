/** The colours of a star (spec §6): the sticker yellow, the gold, white, or the VTuber's own accent. */
const FILL = {
  yellow: "#FDE68A",
  gold: "#FBBF24",
  white: "#FFFFFF",
  accent: "var(--recap-accent)",
} as const;

/**
 * A star with four points, which a card puts down where its mockup has one (spec §6: one to three on a card, fixed, never flashing). It
 * is a picture for the eye and says nothing to a screen reader, and it lets a click through (`pointer-events-none`): a card positions it,
 * so it paints over what is not positioned, a link among them. The colour is a style and not an attribute, so that the accent can name a
 * custom property, which an attribute may not.
 */
export function Sparkle({ size, color, className }: { size: number; color: keyof typeof FILL; className?: string }) {
  return (
    <svg
      data-sparkle=""
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      style={{ fill: FILL[color] }}
      className={className === undefined ? "pointer-events-none" : `pointer-events-none ${className}`}
    >
      <path d="M12 0 L14.6 9.4 L24 12 L14.6 14.6 L12 24 L9.4 14.6 L0 12 L9.4 9.4 Z" />
    </svg>
  );
}
