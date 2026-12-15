"use client";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

/**
 * A round panel, 44 px across: the moon in the light theme and the sun in the dark one. The panel's rule (`.tl-panel`) is in no layer, so its 18 px radius
 * would beat a radius utility on the same element, and the circle is asked for on the element itself. The ring of a focused button is the page's
 * (`.tl-page :focus-visible`), and the button before it is mounted is an empty box of the same size, so that the top bar does not move.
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
      className="tl-panel flex h-11 w-11 flex-none items-center justify-center transition-colors hover:text-[var(--tl-pink)]"
      style={{ borderRadius: "50%" }}
    >
      {isDark ? <Sun size={18} strokeWidth={2.2} /> : <Moon size={18} strokeWidth={2.2} />}
    </button>
  );
}
