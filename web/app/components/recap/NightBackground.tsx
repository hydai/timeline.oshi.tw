import type { ReactNode } from "react";

/**
 * Where the stars are (UI §11.1): nine white dots of 1 to 1.5 px at 0.5 to 0.9 opacity. They stay where they are and never
 * twinkle, so a screenshot or a recording of the page shows the same sky as the page. The link previews draw the same sky.
 */
export const STARS = [
  { left: "8%", top: "6%", size: 1.5, opacity: 0.9 },
  { left: "27%", top: "12%", size: 1, opacity: 0.6 },
  { left: "46%", top: "4%", size: 1.5, opacity: 0.75 },
  { left: "63%", top: "17%", size: 1, opacity: 0.5 },
  { left: "91%", top: "9%", size: 1.5, opacity: 0.8 },
  { left: "14%", top: "31%", size: 1, opacity: 0.55 },
  { left: "78%", top: "34%", size: 1.5, opacity: 0.7 },
  { left: "36%", top: "46%", size: 1, opacity: 0.5 },
  { left: "88%", top: "58%", size: 1, opacity: 0.65 },
] as const;

/**
 * The night of a recap page: the gradient and the font of `.recap-night`, with the stars behind what is drawn on it.
 * `className` places it (`fixed inset-0`, say) and must position it, because the stars are laid out inside it. Put no color,
 * background or type class on it, which `.recap-night` outranks.
 */
export default function NightBackground({ className = "", children }: { className?: string; children?: ReactNode }) {
  return (
    <div className={`recap-night ${className}`}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {STARS.map((star) => (
          <span
            key={`${star.left}-${star.top}`}
            data-star=""
            className="absolute rounded-full bg-white"
            style={{ left: star.left, top: star.top, width: star.size, height: star.size, opacity: star.opacity }}
          />
        ))}
      </div>
      {children}
    </div>
  );
}
