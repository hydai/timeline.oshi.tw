import type { TeaseView } from "@/lib/recap/views/basics";
import { NoBreakUnits } from "../NoBreakUnits";
import { Sparkle } from "../Sparkle";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { nameTier } from "./nameWidth";
import { PaletteAvatar } from "./PaletteAvatar";

/**
 * Where the page draws its decorations under 360 px, which is 280 px across at 320. The two stars stand 84 px to the left of the sticker and 198 px
 * from its left edge, and ran 5 and 7 px past the card's sides there; they come 10 and 12 px closer in. When a long name makes the card taller than
 * its area, the area scrolls and the card starts at its top, where the 「?」 bubble and the gold star, which rise 16 and 20 px over the sticker, ran 12
 * and 16 px past it: the card keeps 20 px of room over the sticker. A name beyond the longest that is published (nameTier) makes the card that tall at
 * 360 x 640 as well, so the page keeps that room for it at any width (BEYOND_ROOM). A story is 360 px wide whatever the screen, and is drawn as the page
 * is at 360 for a name that is published.
 */
const NARROW = { tease: "max-[359px]:pt-5", gold: "max-[359px]:left-[-74px]", white: "max-[359px]:left-[186px]" };
const NONE: typeof NARROW = { tease: "", gold: "", white: "" };
const BEYOND_ROOM = "pt-5";

/**
 * The tease (spec §7.3): the question that the totals answer on the next card, asked of the VTuber's own avatar, which is stuck on like a
 * sticker with a 「?」 on its corner. The question is two phrases, 「11 月，汐月ミナ」 and 「一共播了多久？」, each a block of its own, so that
 * the line breaks after the comma and nowhere else between them. Each breaks as a headline does (HEADLINE), the name with the rest: only at a
 * space or after a punctuation mark, balanced, so that no line splits one of the name's runs. The price is a run with no space that is wider
 * than its line, as a name of thirty kana is: it is cut where the line ends (`wrap-anywhere`), and that can leave a character or two alone
 * under it. On the page, under the question, the hint to guess. It reads only the name and the period, so its image can be posted as a teaser.
 *
 * The page is the card as it is, and the story is the same without the hint: the images that are shared carry no explanatory text (hydai,
 * 2026-12-11). A post is the question alone (spec §11), which is the part of it that a fan would post, with the card's two stars, the gold one
 * over the question's top right and the white one under its bottom left: the sticker and the hint are left out of it, and the decoration is
 * not (R21, spec §6: every card has one to three).
 *
 * The sticker is the PaletteAvatar that the cover's photo card is, in a circle: where the avatar is missing or does not load, its initial is
 * in the palette's colours, as on the cover, and not the site's brand gradient that ChannelAvatar draws.
 */
export function TeaseCard({ view, mode }: { view: TeaseView; mode: CardMode }) {
  const question = (
    <h2 aria-label={view.headline} className="flex flex-col items-center text-center text-recap-ink">
      {view.phrases.map((phrase) => (
        <span key={phrase} className={`block text-[38px] leading-[1.32] ${HEADLINE}`}>
          <NoBreakUnits text={phrase} />
        </span>
      ))}
    </h2>
  );
  if (mode === "post") {
    return (
      <div data-testid="tease" className="relative">
        {question}
        <Sparkle size={26} color="gold" className="absolute top-[-24px] right-[6px]" />
        <Sparkle size={18} color="white" className="absolute bottom-[-14px] left-[6px]" />
      </div>
    );
  }
  const narrow = mode === "page" ? NARROW : NONE;
  const room = mode === "page" && nameTier(view.name) === "beyond" ? BEYOND_ROOM : narrow.tease;
  return (
    <div data-testid="tease" className={`relative flex flex-col items-center text-center ${room}`}>
      <div data-testid="tease-sticker" className="relative h-[130px] w-[130px]">
        <PaletteAvatar
          src={view.avatar}
          name={view.name}
          lazy={mode === "page"}
          className="h-[130px] w-[130px] -rotate-6 rounded-full border-[5px] border-white"
          initialSize="text-[55px]"
        />
        <span
          data-testid="tease-bubble"
          aria-hidden="true"
          className="recap-num absolute top-[-16px] left-[106px] grid h-[54px] w-[54px] rotate-10 place-items-center rounded-full bg-recap-accent text-[34px] leading-none text-recap-ink"
        >
          ?
        </span>
        <Sparkle size={26} color="gold" className={`absolute top-[-20px] left-[-84px] ${narrow.gold}`} />
        <Sparkle size={18} color="white" className={`absolute top-[134px] left-[198px] ${narrow.white}`} />
      </div>
      <div className="mt-10">{question}</div>
      {mode === "page" && <p className="mt-5 text-[15px] leading-[1.4] text-balance text-recap-strong">{view.hint}</p>}
    </div>
  );
}
