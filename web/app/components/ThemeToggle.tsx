"use client";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

/**
 * A round panel, 44 px across: the moon in the light theme and the sun in the dark one. The panel's rule (`.tl-panel`) is in no layer, so its 18 px radius
 * would beat a radius utility on the same element, and the circle is the panel's own modifier, `.tl-round`, which the share button takes as well. The ring
 * of a focused button is the page's (`.tl-page :focus-visible`), which comes in at once: the hover moves the text and nothing else (`transition-[color,background-color]`),
 * since `transition-colors` would move `outline-color` as well and the ring would fade in. The button before it is mounted is an empty box of the same size, so that the
 * top bar does not move.
 */
export default function ThemeToggle() {
  const [mounted, setMounted] = useState(false);
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    setMounted(true);
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  function toggle() {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("theme", next ? "dark" : "light");
    setIsDark(next);
  }

  if (!mounted) return <span className="inline-block h-11 w-11 flex-none" aria-hidden />;

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="切換深淺色模式"
      className="tl-panel tl-round flex h-11 w-11 flex-none items-center justify-center transition-[color,background-color] hover:text-[var(--tl-pink)]"
    >
      {isDark ? <Sun size={18} strokeWidth={2.2} /> : <Moon size={18} strokeWidth={2.2} />}
    </button>
  );
}
