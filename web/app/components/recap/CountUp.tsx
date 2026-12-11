"use client";

import { useEffect, useState } from "react";
import { COUNT_UP_MS, easeOutCubic, type MotionPhase } from "./motion";

/**
 * A number that counts up from 0 to `value` over 800 ms, fast and then slowing (spec §10), as the `phase` from `useMotionPhase` says.
 *
 * - `still` is the final text alone, one text node: a share image, the reader who asked for less motion, the first draw.
 * - `pending` and `play` are the digits for the eye, `aria-hidden`, and the final value for a screen reader, `sr-only`, from the first
 *   draw: a reader is never read a number that is half counted. The digits wait at 0 while `pending` and count while `play`, and
 *   `className` is for them: a still number is a bare text node, which takes its look from the element it is in.
 *
 * `format` writes a number as the card shows it, 「1,620」 for one: it writes every step of the count, and the value at the end. The steps are
 * whole numbers and never more than the value, so that a fraction, 「5.9」, is counted up to and never past: its last whole step would round
 * up to 6, and the count would fall back.
 */
export function CountUp({ value, format, phase, className }: {
  value: number;
  format: (value: number) => string;
  phase: MotionPhase;
  className?: string;
}) {
  if (phase === "still") return <>{format(value)}</>;
  return <Counting value={value} format={format} playing={phase === "play"} className={className} />;
}

function Counting({ value, format, playing, className }: {
  value: number;
  format: (value: number) => string;
  playing: boolean;
  className?: string;
}) {
  const [counted, setCounted] = useState(0);

  useEffect(() => {
    if (!playing) return;
    let started: number | undefined;
    let frame = 0;
    // The first frame is the start of the count, and every frame after it reads the time that the browser gives it.
    const draw = (now: number) => {
      started ??= now;
      const progress = Math.min(1, (now - started) / COUNT_UP_MS);
      setCounted(progress < 1 ? Math.min(value, Math.round(value * easeOutCubic(progress))) : value);
      if (progress < 1) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [playing, value]);

  return (
    <>
      <span aria-hidden="true" className={className}>{format(counted)}</span>
      <span className="sr-only">{format(value)}</span>
    </>
  );
}
