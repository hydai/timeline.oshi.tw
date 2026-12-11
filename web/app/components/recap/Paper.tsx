import type { CSSProperties, ReactNode } from "react";
import type { Surface } from "./surfaces";

/**
 * The paper of a card, or of the page behind the cards (spec §6): an element on one of the surfaces, which gives it its colour, its dots
 * and the tokens that the bars and the cards on it read (globals.css). The night carries its own look as well, `recap-night`, for the
 * cards that have not been redrawn. Put only layout in `className`: the surface's rules are in no layer, and beat any colour or background
 * utility on the same element. `style` is for what belongs to the element itself and no class can say, such as the fonts and the spacing
 * that a share frame sets on its own paper (ShareFrame).
 */
export function Paper({ surface, className, children, testId, style }: {
  surface: Surface;
  className?: string;
  children?: ReactNode;
  testId?: string;
  style?: CSSProperties;
}) {
  const classes = [`recap-surface-${surface}`, surface === "night" ? "recap-night" : null, className].filter(Boolean).join(" ");
  return <div data-testid={testId} className={classes} style={style}>{children}</div>;
}
