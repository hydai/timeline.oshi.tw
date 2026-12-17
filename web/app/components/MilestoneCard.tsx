"use client";
import type { CSSProperties } from "react";
import { Cake, GraduationCap, PartyPopper, type LucideIcon } from "lucide-react";
import type { Milestone, SnapshotChannel } from "@/lib/types";
import { anniversaryYears, daysUntil, milestoneCountdown, milestoneLabel } from "@/lib/milestones";
import ChannelAvatar from "./ChannelAvatar";
import { useChannelPalette } from "./LooksContext";
import NumberText from "./NumberText";
import { Sparkle } from "./recap/Sparkle";
import { paletteVars } from "./recap/surfaces";

export const MILESTONE_ICON: Record<Milestone["type"], LucideIcon> = {
  debut: PartyPopper,
  anniversary: Cake,
  graduate: GraduationCap,
};

/** From this many years the number on a medal has two digits, and is set smaller to stay inside the circle. */
const TWO_DIGIT_YEARS = 10;

/**
 * A milestone on the rail (site redesign §7.8). The day sticker above it already gives the date, so the card says who and what, 「c01 出道 2 週年」, and under
 * it how long to wait, 「還有 3 天」: nothing once the day has passed. The medal at the left is a decoration, since the words say the same: an anniversary's
 * years with 「週年」 after them, or the icon of the milestone where the years are not known. The card is in the colours of its VTuber, which it carries as
 * `--recap-*` on itself, and has the dots of a paper.
 */
export default function MilestoneCard({ milestone, channel, debutYear, nowMs }: {
  milestone: Milestone;
  channel: SnapshotChannel;
  debutYear?: number;
  nowMs: number;
}) {
  const palette = useChannelPalette(milestone.channelId);
  const Icon = MILESTONE_ICON[milestone.type];
  const years = anniversaryYears(milestone, debutYear);
  const countdown = milestoneCountdown(daysUntil(milestone.date, nowMs));

  return (
    <div
      style={paletteVars(palette) as CSSProperties}
      className="tl-card tl-card-milestone relative flex items-center gap-3 overflow-hidden px-3 py-2.5"
    >
      <span aria-hidden="true" className="tl-medal grid h-11 w-11 flex-none place-items-center rounded-full bg-recap-base text-recap-on-base">
        {years === null ? (
          <Icon size={20} strokeWidth={1.9} />
        ) : (
          <span className="flex items-baseline">
            <span className={`tl-num-big leading-none ${years >= TWO_DIGIT_YEARS ? "text-[16px]" : "text-[24px]"}`}>{years}</span>
            <span className="text-[11px]">週年</span>
          </span>
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="tl-card-title text-[15px] leading-[1.4] text-balance">
          {channel.name} <NumberText text={milestoneLabel(milestone, debutYear)} />
        </div>
        {countdown && <NumberText text={countdown} className="mt-0.5 block text-[12.5px]" />}
      </div>
      {channel.group && (
        <span className="hidden flex-none rounded-full border border-[var(--card-border)] px-2 py-px text-[11px] sm:inline">
          {channel.group}
        </span>
      )}
      <span className="relative flex-none">
        <ChannelAvatar src={channel.avatar} name={channel.name} size={34} className="tl-avatar-ring" />
        <Sparkle size={14} color="accent" className="absolute -left-[19px] -top-[9px]" />
      </span>
    </div>
  );
}
