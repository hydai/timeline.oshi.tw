import type { ComponentProps, ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { BookendsCard } from "@/app/components/recap/cards/BookendsCard";
import { CardBody, type CardMode } from "@/app/components/recap/cards/CardBody";
import { CoverCard } from "@/app/components/recap/cards/CoverCard";
import { HEADLINE } from "@/app/components/recap/cards/headline";
import { HighlightCard } from "@/app/components/recap/cards/HighlightCard";
import { Medal } from "@/app/components/recap/cards/Medal";
import { FULL_SIZE_UNITS, LONGEST_UNITS, nameTier, nameUnits } from "@/app/components/recap/cards/nameWidth";
import { PaletteAvatar } from "@/app/components/recap/cards/PaletteAvatar";
import { SummaryCard } from "@/app/components/recap/cards/SummaryCard";
import { TeaseCard } from "@/app/components/recap/cards/TeaseCard";
import { TotalsCard } from "@/app/components/recap/cards/TotalsCard";
import { ShareFrame } from "@/app/components/recap/ShareFrame";
import { surfaceOf } from "@/app/components/recap/surfaces";
import type { Highlight, RecapDocument } from "@/lib/recap/types";
import type { RecapContext } from "@/lib/recap/views/context";
import { bookendsView, coverView, teaseView, totalsView } from "@/lib/recap/views/basics";
import { highlightView } from "@/lib/recap/views/highlight";
import { cardViews, summaryView } from "@/lib/recap/views/labels";
import { monthDocument, recapContext, recapIndex, twitch, yearDocument, youtube } from "../fixtures/recap";
import { BANNED_WORDS } from "./copy-guard";
import { byWholeText, textsOf } from "./text-queries";

// The cover, tease, total hours, first and last streams, highlight and summary cards (UI §6.1, §6.2, §6.14, spec §7.2 to §7.4, §7.8, §7.9), each in
// the three modes of UI §7.4: the page, and the story and post images, which show plain text where the page has links. Every expected string
// is written out by hand from the spec and the fixture, 汐月ミナ's 2026 and her 2026-11. jsdom lays nothing out, so what a
// browser does with these classes (the balanced lines, the glued numbers) is shown in the task's screenshots, not here.

const NAME_22 = "音魂ヒビク / Otodama Hibiku";
/** Beyond the longest name that is published (NAME_22 is of its shape): 4 kana and 36 other characters, 23.8 full-width characters wide. */
const NAME_BEYOND = "汐月ミナ / Shiozuki Mina 2nd Season Official";
const MODES: CardMode[] = ["page", "story", "post"];

/** The size in px that an element's `text-[Npx]` class gives its text. */
const sizeOf = (element: Element) => Number(/text-\[(\d+(?:\.\d+)?)px\]/.exec(element.className)?.[1]);

/** Every size in px that a class of an element of the render sets for its text. */
const sizesIn = (container: HTMLElement) =>
  [...container.querySelectorAll("[class]")].flatMap((element) =>
    [...(element.getAttribute("class") ?? "").matchAll(/\btext-\[(\d+(?:\.\d+)?)px\]/g)].map((match) => Number(match[1])),
  );

/** Every size in px that the style of an element of the render sets for its text: the medal's words are sized by its own size, which no class can say. */
const styleSizesIn = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLElement>("[style]")].flatMap((element) => (element.style.fontSize ? [Number.parseFloat(element.style.fontSize)] : []));

/**
 * R15: the colours of a redrawn card are the roles of the palette, whatever the palette. The only colours it writes itself are the four that
 * every palette shares (the sticker yellow, the gold, the amber, white). Spec §12: no bold, and a share image has no shadow, no backdrop, no
 * blend and no clipped gradient.
 */
function expectOnlyRolesAndFixedColours(container: HTMLElement) {
  const written = [...container.querySelectorAll("[class], [style]")].map((element) => `${element.getAttribute("class") ?? ""} ${element.getAttribute("style") ?? ""}`).join(" ");
  const hexes = [...written.matchAll(/#[0-9a-f]{3,8}\b/gi)].map((match) => match[0].toUpperCase());
  for (const hex of hexes) expect(["#FDE68A", "#FBBF24", "#F59E0B", "#FFFFFF", "#FFF"]).toContain(hex);
  const rgbs = [...written.matchAll(/rgba?\([^)]*\)/gi)].map((match) => match[0].replaceAll(/\s+/g, ""));
  for (const rgb of rgbs) expect(["rgb(253,230,138)", "rgb(251,191,36)", "rgb(245,158,11)", "rgb(255,255,255)"]).toContain(rgb);
  expect(written).not.toMatch(/\b(?:bg|text|border|fill|stroke|decoration)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d/);
  expect(written).not.toMatch(/font-(?:bold|black|semibold|extrabold|medium)|\bshadow|backdrop|mix-blend|bg-clip|recap-gradient-text|text-shadow|filter|blur/);
}

const NO_PREFERENCE = "(prefers-reduced-motion: no-preference)";

/** A browser that has not been asked for less motion, and a watcher of elements that the test tells what is in view. */
function stubBrowser() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === NO_PREFERENCE,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  const watchers: Array<{ watched: Element[]; callback: IntersectionObserverCallback }> = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      readonly watched: Element[] = [];
      constructor(readonly callback: IntersectionObserverCallback) {
        watchers.push(this);
      }
      observe(element: Element) {
        this.watched.push(element);
      }
      unobserve() {}
      disconnect() {}
    },
  );
  return {
    /** Puts the whole of every element that is watched in view. */
    seeAll() {
      act(() => {
        for (const watcher of watchers) {
          watcher.callback(
            watcher.watched.map((target) => ({ target, intersectionRatio: 1, isIntersecting: true }) as IntersectionObserverEntry),
            watcher as unknown as IntersectionObserver,
          );
        }
      });
    },
  };
}

beforeEach(() => {
  vi.spyOn(console, "error");
});

afterEach(() => {
  // What was logged is read before the spy is taken off, and checked after: a test that fails does not hand its spy to the next one.
  const errors = vi.mocked(console.error).mock.calls.map((call) => call.map(String).join(" "));
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  // No React warning from any of these renders: a missing key, an unknown prop, a state update outside act().
  expect(errors).toEqual([]);
});

/** The index of the fixture with no month of 汐月ミナ's published: only her year. */
function yearOnlyIndex() {
  const index = recapIndex();
  index.periods = index.periods.filter((period) => period.kind === "year");
  return index;
}

/**
 * The cards of these tasks, each drawn from a context in a mode. The highlight is a month's card and a year has none, so it is drawn from the
 * month of the fixtures where the context is the year's.
 */
const CARDS: Record<string, (ctx: RecapContext, mode: CardMode) => ReactElement> = {
  cover: (ctx, mode) => <CoverCard view={coverView(ctx)} mode={mode} />,
  tease: (ctx, mode) => <TeaseCard view={teaseView(ctx)} mode={mode} />,
  totals: (ctx, mode) => <TotalsCard view={totalsView(ctx)} mode={mode} />,
  bookends: (ctx, mode) => <BookendsCard view={bookendsView(ctx)} mode={mode} />,
  highlight: (ctx, mode) => <HighlightCard view={highlightView(ctx) ?? highlightView(recapContext(monthDocument()))!} mode={mode} />,
  summary: (ctx, mode) => <SummaryCard view={summaryView(ctx)} mode={mode} />,
};

describe("the cover card", () => {
  it("shows the title, the coverage, the other recaps of the channel and the hint on the page", () => {
    render(<CoverCard view={coverView(recapContext())} mode="page" />);
    expect(screen.getByRole("heading", { name: "2026 直播回顧" })).toBeInTheDocument();
    expect(screen.getByText("YouTube 全年 · Twitch 10/1 起")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "11 月" })).toHaveAttribute("href", "/recap/2026/mina?month=11");
    expect(screen.getByText("往上滑，一張一張看")).toBeInTheDocument();
  });

  // Spec §7.2 and the mockup: the avatar is a photo card with the name and the number of the recap under it, like a collectible's.
  it("names the VTuber and numbers the recap under the photo, and says what the numbers are", () => {
    render(<CoverCard view={coverView(recapContext())} mode="page" />);
    const photo = screen.getByTestId("cover-photo");
    expect(within(photo).getByText("汐月ミナ")).toBeInTheDocument();
    expect(within(photo).getByText("No.2026")).toBeInTheDocument();
    expect(screen.getByText("數字是 timeline.oshi.tw 自己算的，只算有收錄到的直播")).toBeInTheDocument();
    // The group is no longer on the card.
    expect(screen.queryByText("星見企劃")).toBeNull();
    expect(screen.queryByText("個人勢")).toBeNull();
  });

  it("numbers a month's cover like a collectible, and names the period over the words that say what it is", () => {
    render(<CoverCard view={coverView(recapContext(monthDocument()))} mode="page" />);
    expect(within(screen.getByTestId("cover-photo")).getByText("No.2026-11")).toBeInTheDocument();
    const title = screen.getByRole("heading", { name: "2026 年 11 月直播回顧" });
    const [period, what] = [...title.children];
    expect(title.children).toHaveLength(2);
    expect(period).toHaveClass("block", "recap-num-label");
    expect(period!.textContent).toBe("2026 年 11 月");
    expect(what).toHaveClass("block");
    expect(what!.textContent).toBe("直播回顧");
  });

  it("lists the months, earliest first, under the heading of the view, as links that reach 44 px", () => {
    render(<CoverCard view={coverView(recapContext())} mode="page" />);
    const nav = screen.getByRole("navigation", { name: "月回顧" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["10 月", "11 月", "12 月"]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/recap/2026/mina?month=10", "/recap/2026/mina?month=11", "/recap/2026/mina?month=12"]);
    for (const link of links) expect(link).toHaveClass("py-3", "-my-3");
  });

  it("leaves the way into the months out when the channel has none published", () => {
    render(<CoverCard view={coverView(recapContext(yearDocument(), yearOnlyIndex()))} mode="page" />);
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("draws a month with the year and the other months beside it", () => {
    render(<CoverCard view={coverView(recapContext(monthDocument()))} mode="page" />);
    expect(screen.getByRole("heading", { name: "2026 年 11 月直播回顧" })).toBeInTheDocument();
    expect(screen.getByText("YouTube 和 Twitch 全月")).toBeInTheDocument();
    const links = within(screen.getByRole("navigation", { name: "其他回顧" })).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["2026 年度", "10 月", "12 月"]);
    expect(links[0]).toHaveAttribute("href", "/recap/2026/mina");
  });

  // The title's two lines are two blocks, so that a line is never broken in the middle of 「直播回顧」, and the numbers of the period are held
  // to their units.
  it("keeps each line of the title whole, and the numbers of the period with their units", () => {
    render(<CoverCard view={coverView(recapContext(monthDocument()))} mode="page" />);
    const title = screen.getByRole("heading", { name: "2026 年 11 月直播回顧" });
    for (const line of title.children) expect(line).toHaveClass("block", "text-balance");
    expect([...title.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["2026 年", "11 月"]);
  });

  it("balances the note, and keeps the coverage on one line", () => {
    render(<CoverCard view={coverView(recapContext())} mode="page" />);
    expect(screen.getByText("數字是 timeline.oshi.tw 自己算的，只算有收錄到的直播")).toHaveClass("text-balance");
    expect(screen.getByText("YouTube 全年 · Twitch 10/1 起")).toHaveClass("whitespace-nowrap");
  });

  // Review Focus 1: a display name beyond the longest published wraps to two lines at most, with the whole name in its title.
  it("wraps a name beyond the longest published to two lines at most, with the whole name in its title", () => {
    const doc = yearDocument();
    doc.channel.displayName = NAME_BEYOND;
    render(<CoverCard view={coverView(recapContext(doc))} mode="page" />);
    const name = screen.getByText(NAME_BEYOND);
    expect(name).toHaveClass("line-clamp-2", "text-balance");
    expect(name).toHaveAttribute("title", NAME_BEYOND);
    expect(name.childElementCount).toBe(0);
  });

  // R19 (fix round 1). The published names run to 22 characters of CJK and Latin, 14.4 full-width characters wide (NAME_22 is of that shape),
  // the next to 8.6, and the cover must hold every one of them between the bars at 360 x 640, 375 x 667 and 390 x 660 with the whole name and no
  // ellipsis, in the images as well. jsdom lays nothing out, so these tests pin what it can see: how a name is measured, the tier that its width
  // picks, the size and the room that the tier gives the name, and where the clamp starts. The fit itself is measured in a browser, in the report.
  describe("the name by its width", () => {
    /** The size that the name is set in, for each mode: the mockup's, and the one of a name that takes a second line. A story has the room for both. */
    const NAME_SIZES = {
      page: { full: "text-lg", long: "text-sm" },
      story: { full: "text-[18px]", long: "text-[18px]" },
      post: { full: "text-[16px]", long: "text-[14px]" },
    } as const;

    /** The element of the name, with the photo card and the number around it, for a cover drawn with `name` in `mode`. */
    function drawn(name: string, mode: CardMode) {
      const doc = monthDocument();
      doc.channel.displayName = name;
      const { unmount } = render(<CoverCard view={coverView(recapContext(doc))} mode={mode} />);
      return { name: screen.getByTitle(name), photo: screen.getByTestId("cover-photo").className, number: screen.getByText("No.2026-11"), unmount };
    }

    it("measures a name in full-width characters: a Latin letter, a digit, a space or a mark is 0.55 of one", () => {
      expect(nameUnits("")).toBe(0);
      expect(nameUnits("汐月ミナ")).toBe(4);
      expect(nameUnits("Mina")).toBeCloseTo(2.2);
      expect(nameUnits("a b-1")).toBeCloseTo(2.75);
      expect(nameUnits("ミナ Mina")).toBeCloseTo(4.75);
      // Full-width forms count one, half-width ones do not: the middle dot and the exclamation mark of a name's own, and the half-width kana.
      expect(nameUnits("ミナ・ミナ！")).toBe(6);
      expect(nameUnits("ﾐﾅ")).toBeCloseTo(1.1);
      expect(nameUnits("🌙ミ")).toBe(2);
      // The shape of the longest that is published: 5 kana and 17 other characters, and the one beyond it.
      expect(Array.from(NAME_22)).toHaveLength(22);
      expect(nameUnits(NAME_22)).toBeCloseTo(14.35);
      expect(nameUnits(NAME_BEYOND)).toBeCloseTo(23.8);
    });

    it("decides the tier by the width of the name: full up to 7, long up to 15, beyond that longer than any that is published", () => {
      expect([FULL_SIZE_UNITS, LONGEST_UNITS]).toEqual([7, 15]);
      expect(nameTier("汐月ミナ")).toBe("full");
      expect(nameTier("ミ".repeat(7))).toBe("full");
      expect(nameTier("汐月ミナ Mina")).toBe("full");
      expect(nameTier(`${"ミ".repeat(7)}a`)).toBe("long");
      expect(nameTier("汐月ミナ Shiozuki")).toBe("long");
      expect(nameTier(NAME_22)).toBe("long");
      expect(nameTier("ミ".repeat(15))).toBe("long");
      expect(nameTier("ミ".repeat(16))).toBe("beyond");
      expect(nameTier(NAME_BEYOND)).toBe("beyond");
    });

    it.each(MODES)("sets a name up to 7 wide at the size of the mockup in the %s, and a wider one at the smaller size", (mode) => {
      const { full, long } = NAME_SIZES[mode];
      for (const name of ["汐月ミナ", "ミ".repeat(7), "汐月ミナ Mina"]) {
        const view = drawn(name, mode);
        expect(view.name, name).toHaveClass(full);
        if (full !== long) expect(view.name, name).not.toHaveClass(long);
        view.unmount();
      }
      for (const name of [`${"ミ".repeat(7)}a`, "汐月ミナ Shiozuki", NAME_22, NAME_BEYOND]) {
        const view = drawn(name, mode);
        expect(view.name, name).toHaveClass(long);
        if (full !== long) expect(view.name, name).not.toHaveClass(full);
        view.unmount();
      }
    });

    // A wider name takes a second line, and the number goes under it, which the photo card must have the height for. The page's photo card is as
    // tall as the height of the screen leaves, so a wider name asks the screen's height for more (the number that it settles on is measured in a
    // browser); a post has 19 px over under a name of one line and a story 130, and a post gives up some of its card, a story none.
    it("leaves a wider name the room of a second line: a photo card that is less tall on the page, narrower in a post, and as it is in a story", () => {
      const reserved = (classes: string) => Number(/calc\(\(100dvh-(\d+)px\)/.exec(classes)![1]);
      const width = (classes: string) => Number(/w-\[(\d+)px\]/.exec(classes)![1]);
      const photo = (name: string, mode: CardMode) => {
        const view = drawn(name, mode);
        const classes = view.photo;
        view.unmount();
        return classes;
      };
      const room = (name: string) => reserved(photo(name, "page"));
      expect(room("汐月ミナ")).toBe(room("ミ".repeat(7)));
      expect(room("汐月ミナ")).toBeGreaterThanOrEqual(450);
      for (const name of ["汐月ミナ Shiozuki", NAME_22, NAME_BEYOND]) {
        expect(room(name), name).toBe(room(NAME_22));
        // The second line is 17.5 px, and the number is under it: more than the 18 px that the cover has over at every height under 702 px
        // (measured), and less than the 40 that a second line at the size of the mockup and the number would take.
        expect(room(name) - room("汐月ミナ"), name).toBeGreaterThanOrEqual(10);
        expect(room(name) - room("汐月ミナ"), name).toBeLessThanOrEqual(40);
      }

      const post = (name: string) => width(photo(name, "post"));
      expect(post("ミ".repeat(7))).toBe(post("汐月ミナ"));
      for (const name of ["汐月ミナ Shiozuki", NAME_22, NAME_BEYOND]) {
        expect(post(name), name).toBe(post(NAME_22));
        expect(post(name), name).toBeLessThan(post("汐月ミナ"));
        expect(post(name), name).toBeGreaterThanOrEqual(150);
      }
      for (const name of ["汐月ミナ", NAME_22, NAME_BEYOND]) expect(width(photo(name, "story")), name).toBe(232);
    });

    // The number is a line of its own, at the right, when the name leaves it no room: a name of two lines, or of one that is too wide to share it.
    it.each(MODES)("puts the number at the right, beside the name when it fits and under it when it does not, in the %s", (mode) => {
      for (const name of ["汐月ミナ", "汐月ミナ Mina", NAME_22]) {
        const view = drawn(name, mode);
        expect(view.number, name).toHaveClass("ml-auto", "whitespace-nowrap");
        expect(view.number.parentElement, name).toHaveClass("flex", "flex-wrap", "items-baseline");
        expect(view.number.parentElement, name).not.toHaveClass("justify-between");
        expect(view.number.parentElement, name).toContainElement(view.name);
        view.unmount();
      }
    });

    it.each(MODES)("never cuts a name up to the longest published, in the %s, and says it whole in its title", (mode) => {
      for (const name of ["汐月ミナ", "汐月ミナ Shiozuki", NAME_22, "汐月ミナ Shiozuki Minatsuki", "ミ".repeat(15)]) {
        const view = drawn(name, mode);
        expect(view.name, name).not.toHaveClass("line-clamp-2");
        expect(view.name, name).toHaveAttribute("title", name);
        expect(view.name.textContent?.replaceAll("\u00a0", " "), name).toBe(name);
        expect(view.name, name).toHaveClass("text-balance");
        view.unmount();
      }
    });

    it.each(MODES)("cuts a name beyond that to two lines in the %s, with the whole name in its title", (mode) => {
      for (const name of ["ミ".repeat(16), NAME_BEYOND]) {
        const view = drawn(name, mode);
        expect(view.name, name).toHaveClass("line-clamp-2", "text-balance");
        expect(view.name, name).toHaveAttribute("title", name);
        view.unmount();
      }
    });
  });

  // R25: a name breaks as a headline does (HEADLINE), only at its own spaces, so that no line splits one of its runs (spec §12: 只在詞和詞之間
  // 換行). A run with no space that cannot fit its line is cut where the line ends (`wrap-anywhere`), which is the price: it can leave a
  // character or two alone on the last line.
  it("breaks a name only at its own spaces, balanced, and a run with no space only where it cannot fit a line", () => {
    render(<CoverCard view={coverView(recapContext())} mode="page" />);
    const name = screen.getByText("汐月ミナ");
    expect(name).toHaveClass("text-balance", "break-keep", "wrap-anywhere");
  });

  it("crops the avatar to a portrait that fills the photo card, and draws no circle", () => {
    const { container } = render(<CoverCard view={coverView(recapContext())} mode="page" />);
    const picture = container.querySelector("img")!;
    expect(picture).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
    expect(picture).toHaveAttribute("alt", "");
    expect(picture).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(picture).toHaveClass("h-full", "w-full", "object-cover");
    expect(screen.getByTestId("cover-photo").contains(picture)).toBe(true);
    // The photo card is a card with rounded corners and not a circle, which is what the avatar of the other cards is.
    expect(screen.getByTestId("cover-photo").querySelector(".rounded-full")).toBeNull();
  });

  it("draws the channel's initial in the photo card when the avatar is missing, and when it does not load", () => {
    const bare = yearDocument();
    bare.channel.avatar = null;
    const none = render(<CoverCard view={coverView(recapContext(bare))} mode="page" />);
    expect(none.container.querySelector("img")).toBeNull();
    expect(within(screen.getByTestId("cover-photo")).getByText("汐")).toBeInTheDocument();
    none.unmount();
    const { container } = render(<CoverCard view={coverView(recapContext())} mode="page" />);
    expect(screen.queryByText("汐")).toBeNull();
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(within(screen.getByTestId("cover-photo")).getByText("汐")).toBeInTheDocument();
  });

  it.each(["story", "post"] as const)("draws the %s image with the photo card and the period, and nothing to press", (mode) => {
    render(<CoverCard view={coverView(recapContext())} mode={mode} />);
    expect(screen.getByRole("heading", { name: "2026 直播回顧" })).toBeInTheDocument();
    expect(within(screen.getByTestId("cover-photo")).getByText("汐月ミナ")).toBeInTheDocument();
    expect(within(screen.getByTestId("cover-photo")).getByText("No.2026")).toBeInTheDocument();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByText("往上滑，一張一張看")).toBeNull();
    expect(screen.queryByText("數字是 timeline.oshi.tw 自己算的，只算有收錄到的直播")).toBeNull();
  });

  // hydai (2026-12-11, the release check): the images that are shared carry no explanatory text. What the numbers cover is a pill on the page
  // and is not drawn in the story or the post, whose frame says it once, in the note at its foot (the next test).
  it("shows the coverage in a pill on the page, and in neither the story nor the post, for a year and for a month", () => {
    for (const [doc, coverage] of [[yearDocument(), "YouTube 全年 · Twitch 10/1 起"], [monthDocument(), "YouTube 和 Twitch 全月"]] as const) {
      expect(coverView(recapContext(doc)).coverage).toBe(coverage);
      for (const mode of MODES) {
        const { container, unmount } = render(<CoverCard view={coverView(recapContext(doc))} mode={mode} />);
        if (mode === "page") {
          expect(screen.getByText(coverage)).toHaveClass("rounded-full", "whitespace-nowrap");
        } else {
          expect(container.textContent, `${doc.period.id} ${mode}`).not.toContain(coverage);
        }
        unmount();
      }
    }
  });

  it.each(["story", "post"] as const)("leaves the coverage to the note at the foot of the %s frame, which says it once", (mode) => {
    const ctx = recapContext(monthDocument());
    const view = coverView(ctx);
    const { container } = render(
      <ShareFrame ctx={ctx} size={mode} view={view}>
        <CardBody view={view} mode={mode} ctx={ctx} />
      </ShareFrame>,
    );
    expect(container.textContent!.split("YouTube 和 Twitch 全月")).toHaveLength(2);
    expect(within(screen.getByTestId("share-footer")).getByText(/YouTube 和 Twitch 全月/)).toHaveTextContent("非官方統計 · 算到 11/30 · YouTube 和 Twitch 全月");
  });

  // The photo card is 232 px wide in the mockup. A story keeps that, and a post, which has 450 px and not 640 to put it in, takes a smaller
  // one (spec §11). The page's shrinks with the height of the screen, so that the note, the links and the hint that it adds still fit between
  // the bars on a screen as short as 640 px; its class is the one that says so, and the number it settles on is measured in a browser.
  it("sizes the photo card by where it is drawn: shrinking on the page, 232 px in a story, and smaller in a post", () => {
    const width = (mode: CardMode) => {
      const { unmount } = render(<CoverCard view={coverView(recapContext())} mode={mode} />);
      const classes = screen.getByTestId("cover-photo").className;
      unmount();
      return classes;
    };
    expect(width("page")).toMatch(/w-\[min\(232px,.*dvh.*\)\]/);
    expect(width("story")).toContain("w-[232px]");
    const post = /w-\[(\d+)px\]/.exec(width("post"));
    expect(post).not.toBeNull();
    expect(Number(post![1])).toBeLessThan(232);
    expect(Number(post![1])).toBeGreaterThanOrEqual(150);
  });

  // The review of Task 15, Ruling R40: WebKit draws a whole image at low resolution when anything in it has a box-shadow, so the frame of the
  // photo is a gradient of its own with a plate of the base colour behind it, which is solid, and the card has no shadow at all.
  it.each(MODES)("draws the %s photo card with a plate behind it and a gradient frame, and no shadow", (mode) => {
    const { container } = render(<CoverCard view={coverView(recapContext())} mode={mode} />);
    const photo = screen.getByTestId("cover-photo");
    expect(photo).toHaveClass("-rotate-4");
    expect(photo.querySelector("[data-testid='cover-plate']")).toHaveClass("bg-recap-base");
    expect(photo.querySelector("[data-testid='cover-frame']")?.className).toMatch(/bg-\[linear-gradient\(.*var\(--recap-line\).*var\(--recap-accent\).*var\(--recap-light\).*#FDE68A/);
    expect(container.innerHTML).not.toMatch(/shadow/i);
  });

  // The review of Task 8, fix round 1: 「直播回顧」 is the cover's headline, and a headline is 30 to 40 px (spec §12, the global constraints' table).
  // The mockup draws it at about 45 px, and P16 puts the spec's sizes over the mockups': the top of the range on the page and in a story, and a
  // post, which has less room and keeps both of the title's lines, smaller, and still in the range.
  it("draws the title as a headline of 30 to 40 px: 40 px on the page and in a story, and smaller in a post", () => {
    const title = (mode: CardMode) => {
      const { unmount } = render(<CoverCard view={coverView(recapContext(monthDocument()))} mode={mode} />);
      const [, what] = [...screen.getByRole("heading", { name: "2026 年 11 月直播回顧" }).children];
      const size = /text-\[(\d+)px\]/.exec(what!.className);
      unmount();
      return Number(size![1]);
    };
    expect(title("page")).toBe(40);
    expect(title("story")).toBe(40);
    expect(title("post")).toBeLessThan(title("story"));
    for (const mode of MODES) {
      expect(title(mode), mode).toBeGreaterThanOrEqual(30);
      expect(title(mode), mode).toBeLessThanOrEqual(40);
    }
  });
});

describe("the tease card", () => {
  it("asks how long before the totals tell it, in two phrases that break between them", () => {
    render(<TeaseCard view={teaseView(recapContext(monthDocument()))} mode="page" />);
    const title = screen.getByRole("heading", { name: "11 月，汐月ミナ 一共播了多久？" });
    expect(title.children).toHaveLength(2);
    const [who, how] = [...title.children];
    expect(who!.textContent).toBe("11 月，汐月ミナ");
    expect(how!.textContent).toBe("一共播了多久？");
    // Two blocks, so that the line always breaks after the comma, and each is balanced.
    expect(who).toHaveClass("block", "text-balance", "text-[38px]");
    expect(how).toHaveClass("block", "text-balance", "text-[38px]");
    // The numbers of the first phrase are held to their units.
    expect([...who!.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["11 月"]);
  });

  it("sticks the avatar like a sticker, with the 「?」 on it that a screen reader is not read", () => {
    const { container } = render(<TeaseCard view={teaseView(recapContext(monthDocument()))} mode="page" />);
    const picture = container.querySelector("img")!;
    expect(picture).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
    expect(screen.getByTestId("tease-sticker").contains(picture)).toBe(true);
    const mark = screen.getByText("?");
    expect(mark.closest("[aria-hidden='true']")).not.toBeNull();
    expect(mark).toHaveClass("recap-num");
    expect(screen.getByTestId("tease-sticker").contains(mark)).toBe(true);
    // The sticker's border is white and 5 px, the bubble is the accent.
    expect(picture.parentElement).toHaveClass("border-[5px]", "border-white");
    expect(mark.closest("[data-testid='tease-bubble']")).toHaveClass("bg-recap-accent", "text-recap-ink");
  });

  // hydai (2026-12-11, the release check): the images that are shared carry no explanatory text. The hint to guess is the page's, and is drawn in
  // neither the story nor the post.
  it("says the hint under the question on the page, and in neither the story nor the post", () => {
    for (const mode of MODES) {
      const { container, unmount } = render(<TeaseCard view={teaseView(recapContext(monthDocument()))} mode={mode} />);
      if (mode === "page") expect(screen.getByText("先猜猜看，下一張揭曉")).toBeInTheDocument();
      else expect(container.textContent, mode).not.toContain("先猜猜看，下一張揭曉");
      unmount();
    }
  });

  it("draws a year with the year in the first phrase", () => {
    render(<TeaseCard view={teaseView(recapContext())} mode="page" />);
    expect(screen.getByRole("heading", { name: "2026 年，汐月ミナ 一共播了多久？" })).toBeInTheDocument();
  });

  it("draws the channel's initial on the sticker when the avatar is missing", () => {
    const bare = monthDocument();
    bare.channel.avatar = null;
    const { container } = render(<TeaseCard view={teaseView(recapContext(bare))} mode="page" />);
    expect(container.querySelector("img")).toBeNull();
    expect(within(screen.getByTestId("tease-sticker")).getByText("汐")).toBeInTheDocument();
  });

  // A name of 30 characters of kana and Latin (Review Focus 5): each phrase stays a block of its own, balanced, whatever it is.
  it("holds a very long name in its first phrase, which breaks inside the phrase and not between the phrases", () => {
    const doc = monthDocument();
    doc.channel.displayName = "天空ノ星詠みの巫女クロエ / Chloe the Stargazing Priestess";
    render(<TeaseCard view={teaseView(recapContext(doc))} mode="page" />);
    const title = screen.getByRole("heading", { name: /^11 月，天空ノ星詠みの巫女クロエ \/ Chloe the Stargazing Priestess 一共播了多久？$/ });
    expect(title.children).toHaveLength(2);
    for (const line of title.children) expect(line).toHaveClass("block", "text-balance", "break-keep", "wrap-anywhere");
    expect(title.children[0]!.textContent).toBe("11 月，天空ノ星詠みの巫女クロエ / Chloe the Stargazing Priestess");
    expect(title.children[1]!.textContent).toBe("一共播了多久？");
  });

  // R25: the name breaks as the rest of its phrase does, as a headline (HEADLINE): only at its own spaces, so that no line splits one of its
  // runs. A run with no space that cannot fit its line, as this name of thirty kana, is cut where the line ends, which is the price: it can
  // leave a character or two alone on the last line.
  it("breaks the name in the first phrase as a headline, only at its own spaces, and sets none of it apart", () => {
    const doc = monthDocument();
    doc.channel.displayName = "しおづきみなのまったりおしゃべりほうそうきょくのおたのしみぶくろです";
    render(<TeaseCard view={teaseView(recapContext(doc))} mode="page" />);
    const title = screen.getByRole("heading", { level: 2 });
    expect(title.children[0]).toHaveClass("block", "text-balance", "break-keep", "wrap-anywhere");
    expect(title.children[0]!.textContent).toBe("11 月，しおづきみなのまったりおしゃべりほうそうきょくのおたのしみぶくろです");
    expect(title.querySelector("[class*='word-break']")).toBeNull();
    expect(title.querySelector("[data-testid='tease-name']")).toBeNull();
  });

  // 「每張卡都要能分享」, and this one posts as a teaser: the image is the question and nothing else, with no hint to guess at and nothing that
  // gives the answer away. The stars are not the sticker or the hint: they are the card's decoration (R21), and spec §6 gives every card one to three.
  it("draws the post image with the question only, and one or two of the tease's stars", () => {
    const { container } = render(<TeaseCard view={teaseView(recapContext(monthDocument()))} mode="post" />);
    expect(screen.getByRole("heading", { name: "11 月，汐月ミナ 一共播了多久？" })).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.queryByTestId("tease-sticker")).toBeNull();
    expect(screen.queryByText("?")).toBeNull();
    expect(screen.queryByText("先猜猜看，下一張揭曉")).toBeNull();
    const stars = container.querySelectorAll("[data-sparkle]").length;
    expect(stars).toBeGreaterThanOrEqual(1);
    expect(stars).toBeLessThanOrEqual(2);
    expect(textsOf(container)).toEqual(["11 月", "，汐月ミナ", "一共播了多久？"]);
  });

  it("draws the story image the way the page is but for the hint, with nothing to press", () => {
    const { container } = render(<TeaseCard view={teaseView(recapContext(monthDocument()))} mode="story" />);
    expect(screen.getByTestId("tease-sticker")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "11 月，汐月ミナ 一共播了多久？" })).toBeInTheDocument();
    expect(container.querySelectorAll("a, button")).toHaveLength(0);
  });

  // R21 (fix round 1): every mode draws one to three, a post fewer because it has less to put them round.
  it.each(MODES)("draws one to three sparkles in the %s", (mode) => {
    const { container } = render(<TeaseCard view={teaseView(recapContext(monthDocument()))} mode={mode} />);
    const sparkles = container.querySelectorAll("[data-sparkle]").length;
    expect(sparkles).toBeGreaterThanOrEqual(1);
    expect(sparkles).toBeLessThanOrEqual(3);
  });

  it("keeps the tease's own stars in a post: each is one that the page draws, of the same size and colour", () => {
    const starsOf = (mode: CardMode) => {
      const { container, unmount } = render(<TeaseCard view={teaseView(recapContext(monthDocument()))} mode={mode} />);
      const stars = [...container.querySelectorAll("[data-sparkle]")].map((star) => `${star.getAttribute("width")} ${star.getAttribute("style")}`);
      unmount();
      return stars;
    };
    const page = starsOf("page");
    const post = starsOf("post");
    expect(post.length).toBeGreaterThanOrEqual(1);
    for (const star of post) expect(page, star).toContain(star);
  });
});

// The review of Task 8, fix round 1: a redrawn card paints with the palette's roles only, so where the avatar is missing or does not load, the
// cover's photo and the tease's sticker both draw the initial in `strong` on `soft`, in the font's one weight, and not the brand gradient with a
// white bold initial that the site's ChannelAvatar draws. They are one component (PaletteAvatar), which the 收藏卡 will draw as a third.
describe("the avatar of the cover and of the tease", () => {
  const CARDS = {
    cover: { draw: (ctx: RecapContext) => <CoverCard view={coverView(ctx)} mode="page" />, frame: "cover-photo" },
    tease: { draw: (ctx: RecapContext) => <TeaseCard view={teaseView(ctx)} mode="page" />, frame: "tease-sticker" },
  } as const;
  const IDS = ["cover", "tease"] as const;
  /** What ChannelAvatar's fallback is made of, and what the font does not have. */
  const OFF_PALETTE = /bg-linear|from-accent|to-accent|text-white|font-(?:bold|semibold|extrabold|black)/;

  const expectOnPalette = (frame: string) => {
    const initial = within(screen.getByTestId(frame)).getByText("汐");
    expect(initial).toHaveClass("text-recap-strong");
    const avatar = initial.closest("[data-testid='palette-avatar']")!;
    expect(avatar).not.toBeNull();
    expect(avatar).toHaveClass("bg-recap-soft", "overflow-hidden");
    expect(avatar.outerHTML).not.toMatch(OFF_PALETTE);
    expect(avatar).toHaveAttribute("aria-hidden", "true");
  };

  it.each(IDS)("draws the initial in the palette's colours and in the one weight where the %s has no avatar", (id) => {
    const bare = monthDocument();
    bare.channel.avatar = null;
    const { container } = render(CARDS[id].draw(recapContext(bare)));
    expect(container.querySelector("img")).toBeNull();
    expectOnPalette(CARDS[id].frame);
  });

  it.each(IDS)("draws it where the picture of the %s does not load, and not before", (id) => {
    const { container } = render(CARDS[id].draw(recapContext(monthDocument())));
    expect(screen.queryByText("汐")).toBeNull();
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expectOnPalette(CARDS[id].frame);
  });

  it.each(IDS)("draws the picture of the %s cropped to fill its box, with no referrer, and asks for it late only on the page", (id) => {
    const { container, unmount } = render(CARDS[id].draw(recapContext(monthDocument())));
    const picture = container.querySelector("img")!;
    expect(picture).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
    expect(picture).toHaveAttribute("alt", "");
    expect(picture).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(picture).toHaveClass("h-full", "w-full", "object-cover");
    expect(picture).toHaveAttribute("loading", "lazy");
    expect(picture.closest("[data-testid='palette-avatar']")).not.toBeNull();
    unmount();
    // A share image is drawn on a stage outside the screen, where a late picture is never asked for.
    const frame = render(id === "cover" ? <CoverCard view={coverView(recapContext(monthDocument()))} mode="story" /> : <TeaseCard view={teaseView(recapContext(monthDocument()))} mode="story" />);
    expect(frame.container.querySelector("img")).not.toHaveAttribute("loading");
  });

  it("leaves the shape and the size to the card: a card in the cover, a circle in the tease", () => {
    const cover = render(<CoverCard view={coverView(recapContext(monthDocument()))} mode="page" />);
    const photo = within(screen.getByTestId("cover-photo")).getByTestId("palette-avatar");
    expect(photo).toHaveClass("aspect-[214/252]", "rounded-[13px]");
    expect(photo).not.toHaveClass("rounded-full");
    cover.unmount();
    render(<TeaseCard view={teaseView(recapContext(monthDocument()))} mode="page" />);
    const sticker = within(screen.getByTestId("tease-sticker")).getByTestId("palette-avatar");
    expect(sticker).toHaveClass("h-[130px]", "w-[130px]", "rounded-full", "border-[5px]", "border-white");
  });

  // The component on its own, which the 收藏卡 will draw a third time: the box and the size of the initial are the card's, and the initial is the
  // first character of the name, in capitals, or a V where the name has none.
  it.each([
    ["mina", "M"],
    ["  汐月ミナ", "汐"],
    ["😀 Fan", "😀"],
    ["   ", "V"],
    ["", "V"],
  ])("draws the initial of %j as %j, in the box and at the size that it is given", (name, initial) => {
    render(<PaletteAvatar src={null} name={name} lazy={false} className="h-10 w-10 rounded-full" initialSize="text-[20px]" />);
    const box = screen.getByTestId("palette-avatar");
    expect(box).toHaveClass("h-10", "w-10", "rounded-full", "overflow-hidden", "bg-recap-soft");
    expect(within(box).getByText(initial)).toHaveClass("text-[20px]", "text-recap-strong");
  });
});

describe("the total hours card", () => {
  it("shows the lead, the hours, the conversion and the two boxes on the page", () => {
    render(<TotalsCard view={totalsView(recapContext())} mode="page" />);
    expect(byWholeText("2026 年，汐月ミナ一共播了")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "512 小時" })).toBeInTheDocument();
    expect(byWholeText("等於不吃不睡，連續播了 21 天又 8 小時")).toBeInTheDocument();
    expect(screen.getByText("182")).toBeInTheDocument();
    expect(screen.getByText("場直播")).toBeInTheDocument();
    expect(screen.getByText("168")).toBeInTheDocument();
    expect(screen.getByText("天有開台")).toBeInTheDocument();
  });

  it("sets the hours in the number font, 120 px, with digits of one width, and the unit on a pill in the accent", () => {
    render(<TotalsCard view={totalsView(recapContext())} mode="page" />);
    const number = screen.getByText("512");
    expect(number).toHaveClass("recap-num", "text-[120px]", "tabular-nums");
    expect(number.className).not.toMatch(/font-(?:bold|black|semibold|extrabold)/);
    const unit = screen.getByText("小時");
    expect(unit).toHaveClass("bg-recap-accent", "text-recap-ink", "whitespace-nowrap", "-rotate-7");
  });

  // R20 (fix round 1): the card lies on the base surface, and the base of a bright palette is yellow (#EAC93E in the bright palette of Task 2),
  // where the sticker yellow and the gold of a star vanish. A star on the base is the VTuber's own accent (gold on the violet palette, so the
  // look of the mockup stays) or white, whatever the palette. The light and the soft cards keep the yellows their mockups draw.
  it.each(MODES)("draws its stars in the accent or in white, and not in a yellow that the base colour of a palette can swallow, in the %s", (mode) => {
    const { container } = render(<TotalsCard view={totalsView(recapContext())} mode={mode} />);
    const stars = [...container.querySelectorAll("[data-sparkle]")];
    expect(stars.length).toBeGreaterThanOrEqual(1);
    expect(stars.length).toBeLessThanOrEqual(3);
    for (const star of stars) {
      expect(star.getAttribute("style")).toMatch(/fill:\s*(?:var\(--recap-accent\)|#fff(?:fff)?|rgb\(255,\s*255,\s*255\))/i);
      expect(star.getAttribute("style")).not.toMatch(/#FDE68A|#FBBF24|253,\s*230,\s*138|251,\s*191,\s*36/i);
    }
  });

  it("sets a number of four characters or more smaller, so that it and its pill fit the narrowest screen", () => {
    const doc = yearDocument();
    doc.totals.minutes = 2000 * 60;
    render(<TotalsCard view={totalsView(recapContext(doc))} mode="page" />);
    expect(screen.getByText("2,000")).toHaveClass("recap-num", "tabular-nums");
    expect(screen.getByText("2,000").className).toMatch(/text-\[(?:7\d|8\d|9\d)px\]/);
  });

  // The conversion is two lines, and the break is after the comma, always.
  it("says the conversion in two lines, the first ending at its comma, and keeps every number with its unit", () => {
    render(<TotalsCard view={totalsView(recapContext())} mode="page" />);
    const conversion = byWholeText("等於不吃不睡，連續播了 21 天又 8 小時");
    expect(conversion.children).toHaveLength(2);
    const [first, second] = [...conversion.children];
    expect(first).toHaveClass("block", "text-balance");
    expect(first!.textContent).toBe("等於不吃不睡，");
    expect(second).toHaveClass("block", "text-balance");
    expect(second!.textContent).toBe("連續播了 21 天又 8 小時");
    expect([...second!.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["21 天", "8 小時"]);
  });

  it("has no grid of days, whatever the number of hours", () => {
    for (const hours of [20, 48, 512, 2000]) {
      const doc = yearDocument();
      doc.totals.minutes = hours * 60;
      const { container, unmount } = render(<TotalsCard view={totalsView(recapContext(doc))} mode="page" />);
      expect(screen.queryByRole("img")).toBeNull();
      expect(screen.queryByText(/一格是/)).toBeNull();
      expect(container.querySelector("figure, figcaption")).toBeNull();
      unmount();
    }
  });

  it("leaves the conversion out under a day", () => {
    const doc = yearDocument();
    doc.totals.minutes = 23 * 60;
    render(<TotalsCard view={totalsView(recapContext(doc))} mode="page" />);
    expect(screen.getByRole("heading", { name: "23 小時" })).toBeInTheDocument();
    expect(screen.queryByText(/等於/)).toBeNull();
    expect(screen.getByText("場直播")).toBeInTheDocument();
  });

  it("draws a month", () => {
    render(<TotalsCard view={totalsView(recapContext(monthDocument()))} mode="page" />);
    expect(byWholeText("11 月，汐月ミナ一共播了")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "60 小時" })).toBeInTheDocument();
    expect(byWholeText("等於不吃不睡，連續播了 2 天又 12 小時")).toBeInTheDocument();
    expect(screen.getByText("18")).toBeInTheDocument();
    expect(screen.getByText("17")).toBeInTheDocument();
  });

  it("balances the lead, and keeps every number with its unit", () => {
    render(<TotalsCard view={totalsView(recapContext(monthDocument()))} mode="page" />);
    const lead = screen.getByText("，汐月ミナ一共播了", { exact: false });
    // R25: the lead carries the VTuber's name, so it breaks as a headline does (HEADLINE), only at its spaces and after its punctuation, never
    // inside one of the name's runs; a run with no space is cut only where it cannot fit its line, which can leave 「播了」 alone: the price.
    expect(lead).toHaveClass("text-balance", "break-keep", "wrap-anywhere");
    expect([...lead.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["11 月"]);
    // The label of a box is not broken: 「天有開台」 is 60 px wide, and beside a number of three digits in a box of 126 px (360 px of width,
    // a story image) it would have left 「天有」 over 「開台」. The box wraps its row instead, and the label moves under the number whole.
    for (const label of ["場直播", "天有開台"]) {
      expect(screen.getByText(label)).toHaveClass("whitespace-nowrap");
      expect(screen.getByText(label).parentElement).toHaveClass("flex", "flex-wrap", "items-baseline");
    }
  });

  it("sets the two boxes side by side, in white, with the number in the strong colour and a punch between them in the paper's own", () => {
    render(<TotalsCard view={totalsView(recapContext(monthDocument()))} mode="page" />);
    const boxes = screen.getByTestId("totals-boxes");
    expect(boxes).toHaveClass("flex");
    expect(boxes.children).toHaveLength(2);
    for (const box of boxes.children) expect(box).toHaveClass("bg-white");
    expect(screen.getByText("18")).toHaveClass("recap-num", "text-recap-strong");
    expect(screen.getByText("場直播")).toHaveClass("text-recap-ink");
    const punches = boxes.querySelectorAll("[data-testid='totals-punch']");
    expect(punches).toHaveLength(2);
    for (const punch of punches) expect(punch).toHaveClass("bg-surface-bg", "rounded-full");
  });

  it("draws the story image the way the page is, with nothing to press", () => {
    const { container } = render(<TotalsCard view={totalsView(recapContext())} mode="story" />);
    expect(byWholeText("等於不吃不睡，連續播了 21 天又 8 小時")).toBeInTheDocument();
    expect(screen.getByText("182")).toBeInTheDocument();
    expect(container.querySelectorAll("a, button")).toHaveLength(0);
  });

  // The counter does what a person would say, which is the final number: in a share image there is no counting.
  it("draws a post with the boxes side by side and smaller, over the lead, the number and the conversion", () => {
    const size = (id: string, mode: CardMode) => {
      const { unmount } = render(<TotalsCard view={totalsView(recapContext())} mode={mode} />);
      const classes = screen.getByText(id).className;
      unmount();
      return Number(/text-\[(\d+)px\]/.exec(classes)![1]);
    };
    const { container } = render(<TotalsCard view={totalsView(recapContext())} mode="post" />);
    expect(byWholeText("2026 年，汐月ミナ一共播了")).toBeInTheDocument();
    expect(screen.getByText("512")).toBeInTheDocument();
    expect(byWholeText("等於不吃不睡，連續播了 21 天又 8 小時")).toBeInTheDocument();
    const boxes = screen.getByTestId("totals-boxes");
    expect(boxes).toHaveClass("flex");
    expect(boxes.children).toHaveLength(2);
    expect(screen.getByText("182")).toBeInTheDocument();
    expect(screen.getByText("168")).toBeInTheDocument();
    expect(container.querySelector("figure")).toBeNull();
    cleanup();
    expect(size("182", "post")).toBeLessThan(size("182", "story"));
    expect(size("512", "post")).toBeLessThan(size("512", "story"));
  });
});

// Review Focus 3: the number counts up on the page, once, and an image is the final state. The page is drawn the way a browser that allows
// motion and can watch an element draws it; jsdom has neither, so the tests give it both, as motion.test.tsx does.
describe("the hours that count up", () => {
  /** The page's frames, which the test delivers one at a time, as motion.test.tsx does: `step(ms)` moves the clock on and draws the frame that was waiting. */
  function stubFrames() {
    // A page's clock does not start at 0.
    let clock = 1000;
    let lastId = 0;
    const waiting = new Map<number, FrameRequestCallback>();
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      waiting.set(++lastId, callback);
      return lastId;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => waiting.delete(id));
    return {
      get waiting() {
        return waiting.size;
      },
      step(ms: number) {
        clock += ms;
        const due = [...waiting.values()];
        waiting.clear();
        act(() => due.forEach((callback) => callback(clock)));
      },
    };
  }

  // The review of Task 8, fix round 1: the share image of the totals is drawn while its page twin is mounted, and counting. It must be the final
  // number whatever the page is doing, and what the page does must not reach it: the page card is kept mounted (pending, then playing, then
  // done) while the frame is drawn and read, and the frame is the same at each step.
  it("counts the hours up on the page, and draws the final number in a share image of the same view while the page is still counting", () => {
    const browser = stubBrowser();
    const frames = stubFrames();
    const ctx = recapContext(monthDocument());
    const view = totalsView(ctx);

    const page = render(<CardBody view={view} mode="page" ctx={ctx} />);
    const root = page.container.querySelector("[data-motion]")!;
    // Waiting to come into view, the page's number is the digits for the eye at 0, and the final one for a screen reader.
    expect(root).toHaveAttribute("data-motion", "pending");
    const counter = page.container.querySelector("h2 [aria-hidden='true']")!;
    expect(counter.textContent).toBe("0");
    expect(page.container.querySelector("h2 .sr-only")!.textContent).toBe("60");
    expect(screen.getByRole("heading", { name: "60 小時" })).toBeInTheDocument();
    // A pending card asks for no frame.
    expect(frames.waiting).toBe(0);

    // The share image of the same view, with the page card still mounted: one text node of the digits, no counter, and nothing that moves.
    const frame = render(
      <ShareFrame ctx={ctx} size="story" view={view}>
        <CardBody view={view} mode="story" ctx={ctx} />
      </ShareFrame>,
    );
    const number = frame.container.querySelector(".recap-num")!;
    const drawn = frame.container.innerHTML;
    const assertFinal = () => {
      expect(frame.container.querySelector(".recap-num")).toBe(number);
      expect(number.textContent).toBe("60");
      expect(number.childNodes).toHaveLength(1);
      expect(number.firstChild!.nodeType).toBe(Node.TEXT_NODE);
      for (const hidden of frame.container.querySelectorAll("[aria-hidden='true']")) expect(hidden.textContent).not.toMatch(/\d/);
      expect(frame.container.querySelector(".sr-only")).toBeNull();
      expect(frame.container.querySelector("[data-motion]")).toHaveAttribute("data-motion", "still");
      // The frame is what it was when it was drawn: no digit of the page's count has reached it.
      expect(frame.container.innerHTML).toBe(drawn);
    };
    assertFinal();
    expect(counter.textContent).toBe("0");

    // The page card comes into view and counts, and is part of the way when the frame is read: its hidden digits are neither 0 nor 60.
    browser.seeAll();
    expect(root).toHaveAttribute("data-motion", "play");
    frames.step(0);
    frames.step(200);
    expect(counter.textContent).toBe("35");
    expect(page.container.querySelector("h2 .sr-only")!.textContent).toBe("60");
    assertFinal();

    // And when the page has finished, the frame is the same again.
    frames.step(600);
    expect(counter.textContent).toBe("60");
    assertFinal();
  });

  it("draws the final number at once for a reader who asked for less motion", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    const ctx = recapContext(monthDocument());
    const { container } = render(<CardBody view={totalsView(ctx)} mode="page" ctx={ctx} />);
    expect(container.querySelector("[data-motion]")).toHaveAttribute("data-motion", "still");
    expect(container.querySelector(".recap-num")!.textContent).toBe("60");
    expect(container.querySelector("h2 [aria-hidden='true']")).toBeNull();
  });

  it("writes the hours of a long recap with their separator at every step, and at the end", () => {
    stubBrowser();
    const doc = yearDocument();
    doc.totals.minutes = 2000 * 60;
    const ctx = recapContext(doc);
    const { container } = render(<CardBody view={totalsView(ctx)} mode="page" ctx={ctx} />);
    expect(container.querySelector("h2 .sr-only")!.textContent).toBe("2,000");
    expect(container.querySelector("h2 [aria-hidden='true']")!.textContent).toBe("0");
  });

  // M1 (ledger L203): the pill 「小時」 is tucked under the number's corner and follows its width, which grows a digit at a time as it counts. An
  // invisible copy of the final number holds the number's cell at its final width from the first draw, the digits stand at its right, and the
  // pill does not move. A still number is its final text alone and needs none.
  it("holds the number at its final width while it counts, so that the pill stays where the count ends", () => {
    const browser = stubBrowser();
    const frames = stubFrames();
    const ctx = recapContext(monthDocument());
    const { container } = render(<CardBody view={totalsView(ctx)} mode="page" ctx={ctx} />);
    const heading = container.querySelector("h2")!;
    const sizer = within(heading).getByTestId("totals-sizer");
    const counter = heading.querySelector("[aria-hidden='true']")!;
    expect(counter).not.toBe(sizer);
    expect(sizer.textContent).toBe("60");
    expect(sizer).toHaveAttribute("aria-hidden", "true");
    expect(sizer).toHaveClass("invisible", "col-start-1", "row-start-1");
    expect(counter).toHaveClass("col-start-1", "row-start-1");
    expect(sizer.parentElement).toBe(counter.parentElement);
    expect(sizer.parentElement).toHaveClass("grid", "justify-items-end");
    browser.seeAll();
    frames.step(0);
    frames.step(200);
    expect(counter.textContent).toBe("35");
    expect(sizer.textContent).toBe("60");
  });

  it("has no copy of the number for its width when the number is still", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    const ctx = recapContext(monthDocument());
    const { container } = render(<CardBody view={totalsView(ctx)} mode="page" ctx={ctx} />);
    expect(container.querySelector("[data-testid='totals-sizer']")).toBeNull();
    expect(container.querySelector(".recap-num")!.childNodes).toHaveLength(1);
  });
});

// The first and the last stream (spec §7.8, §11, §12; Task 11): the headline over two polaroids, the first one tilted one way and the last the
// other, each pinned with washi tape and with a picture, a caption and a title, and a dashed line from one to the other that says how many
// streams there were between them. The card is drawn on the light surface. A polaroid's picture is the thumbnail of its stream, or the channel's
// avatar for one that has none (Twitch's), and the initial of the channel where that does not load either. A month of one stream is one polaroid.
describe("the first and last streams card", () => {
  const month = () => recapContext(monthDocument());
  /** A context whose one stream is both the first and the last. */
  function oneStream(make: () => RecapDocument = monthDocument) {
    const doc = make();
    doc.last = doc.first;
    doc.totals.sessions = 1;
    return recapContext(doc);
  }
  const polaroids = () => screen.getAllByTestId("bookends-polaroid");
  const bookends = (mode: CardMode, ctx: RecapContext = month()) => <BookendsCard view={bookendsView(ctx)} mode={mode} />;

  it("pins the first and the last stream as polaroids, with the streams between them on the line", () => {
    render(bookends("page"));
    expect(screen.getByRole("heading", { name: "從 11/1 一路播到 11/30" })).toBeInTheDocument();
    const [first, last] = polaroids();
    expect(polaroids()).toHaveLength(2);
    expect(within(first!).getByText("11/1 第一場")).toBeInTheDocument();
    expect(within(first!).getByText("【早安】十一月第一場")).toBeInTheDocument();
    expect(within(last!).getByText("11/30 最後一場")).toBeInTheDocument();
    expect(within(last!).getByText("【晚安】月底雜談")).toBeInTheDocument();
    // The line is the one that the dashes make, and says what is between the two.
    const line = screen.getByTestId("bookends-line");
    expect(within(line).getByTestId("bookends-between")).toBe(byWholeText("中間還有 16 場"));
  });

  it("reads a year's the same way, with its Twitch stream's avatar where a thumbnail would be", () => {
    const { container } = render(bookends("page", recapContext()));
    expect(screen.getByRole("heading", { name: "從 1/1 一路播到 12/31" })).toBeInTheDocument();
    const [first, last] = polaroids();
    expect(within(first!).getByText("1/1 第一場")).toBeInTheDocument();
    expect(within(first!).getByText("【新年】2026 第一場直播！")).toBeInTheDocument();
    expect(within(last!).getByText("12/31 最後一場")).toBeInTheDocument();
    expect(within(last!).getByText("跨年倒數")).toBeInTheDocument();
    expect(byWholeText("中間還有 180 場")).toBeInTheDocument();
    expect(within(first!).getByTestId("bookends-picture").querySelector("img")).toHaveAttribute("src", "https://i.ytimg.com/vi/minaFirst01/hqdefault.jpg");
    expect(within(last!).getByTestId("bookends-picture").querySelector("img")).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
    expect(within(last!).getByTestId("palette-avatar")).toBeInTheDocument();
    expect(container.querySelectorAll("img")).toHaveLength(2);
  });

  it("shows one polaroid for a month of one stream, and the headline that says so, with no line and no count", () => {
    render(bookends("page", oneStream()));
    expect(screen.getByRole("heading", { name: "這個月的第一場，也是最後一場" })).toBeInTheDocument();
    expect(polaroids()).toHaveLength(1);
    expect(screen.queryByTestId("bookends-line")).toBeNull();
    expect(screen.queryByText(/中間還有/)).toBeNull();
    // Nothing is first or last of one: the stream is named by its time alone.
    expect(within(polaroids()[0]!).getByText("11/1（日）09:00")).toBeInTheDocument();
    expect(within(polaroids()[0]!).getByText("【早安】十一月第一場")).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("says a year of one stream the same way", () => {
    render(bookends("page", oneStream(yearDocument)));
    expect(screen.getByRole("heading", { name: "這一年的第一場，也是最後一場" })).toBeInTheDocument();
    expect(polaroids()).toHaveLength(1);
    expect(within(polaroids()[0]!).getByText("1/1（四）20:58")).toBeInTheDocument();
  });

  it("draws the polaroids white and 6 px round, tilted against each other, the later one lower and to the right", () => {
    render(bookends("page"));
    const [first, last] = polaroids();
    for (const polaroid of [first!, last!]) expect(polaroid).toHaveClass("bg-white", "rounded-[6px]", "w-[200px]");
    expect(first).toHaveClass("-rotate-[5deg]");
    expect(last).toHaveClass("rotate-[4deg]");
    // The mockup staggers them: the first stands at the left, the last at the right.
    expect(first!.parentElement!.parentElement).toHaveClass("justify-start");
    expect(last!.parentElement!.parentElement).toHaveClass("justify-end");
  });

  it("leaves each tilted polaroid 8 px from the edge it leans toward, for the box that the card is in clips what is past it", () => {
    render(bookends("page"));
    const [first, last] = polaroids();
    expect(first!.parentElement).toHaveClass("ml-2");
    expect(last!.parentElement).toHaveClass("mr-2");
  });

  it("tilts the one polaroid of a month of one stream, and sets it in the middle", () => {
    render(bookends("page", oneStream()));
    expect(polaroids()[0]).toHaveClass("-rotate-[3deg]");
    expect(polaroids()[0]!.parentElement!.parentElement).toHaveClass("justify-center");
  });

  it("sticks each polaroid on with a strip of tape in the palette's accent, for the eye only", () => {
    render(bookends("page"));
    for (const polaroid of polaroids()) {
      const tape = within(polaroid).getByTestId("bookends-tape");
      expect(tape).toHaveAttribute("aria-hidden", "true");
      // The mockup's rgba(94, 234, 212, 0.8) is the accent at 80%.
      expect(tape).toHaveClass("bg-recap-accent", "opacity-80", "pointer-events-none", "absolute");
    }
  });

  it("joins the polaroids with a dashed line of the strong colour, which is drawn for the eye, and puts the count in its bend", () => {
    render(bookends("page"));
    const line = screen.getByTestId("bookends-line");
    expect(line).toHaveClass("pointer-events-none", "absolute");
    // It is a child of the last polaroid's own box and ends 8 px inside that box's left edge, so it meets the polaroid at any width of the card.
    expect(line.parentElement).toContainElement(polaroids()[1]!);
    expect(line.parentElement).toHaveClass("relative");
    expect(line).toHaveClass("right-[calc(100%-8px)]");
    const drawing = line.querySelector("svg")!;
    expect(drawing).toHaveAttribute("aria-hidden", "true");
    const path = drawing.querySelector("path")!;
    expect(path).toHaveClass("fill-none", "stroke-recap-strong");
    expect(path).toHaveAttribute("stroke-dasharray", "5 6");
    expect(path).toHaveAttribute("stroke-width", "2");
    // The count is text, and a screen reader reads it where the line is.
    const between = within(line).getByTestId("bookends-between");
    expect(between).toHaveTextContent("中間還有 16 場");
    expect(between).not.toHaveAttribute("aria-hidden");
    expect(between).toHaveClass("text-[14px]", "text-recap-strong");
  });

  it("breaks the count only at its space, balanced, with its number held to its unit", () => {
    render(bookends("page"));
    const between = screen.getByTestId("bookends-between");
    expect(between).toHaveClass(...HEADLINE.split(" "));
    expect([...between.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["16 場"]);
  });

  it("draws one to three stars: the accent near the headline and a gold one by the line, which a light surface shows", () => {
    const { container } = render(bookends("page"));
    const stars = [...container.querySelectorAll<SVGElement>("[data-sparkle]")];
    expect(stars).toHaveLength(2);
    for (const star of stars) {
      expect(star).toHaveAttribute("aria-hidden", "true");
      expect(star).toHaveClass("pointer-events-none");
    }
    expect(stars[0]!.getAttribute("style")).toMatch(/fill:\s*var\(--recap-accent\)/);
    expect(stars[0]).toHaveAttribute("width", "26");
    expect(stars[1]!.getAttribute("style")).toMatch(/fill:\s*(?:#FBBF24|rgb\(251,\s*191,\s*36\))/i);
    expect(stars[1]).toHaveAttribute("width", "16");
  });

  it("draws the stars of a month of one stream as well, since the card has a headline and a polaroid to put them by", () => {
    const { container } = render(bookends("page", oneStream()));
    const stars = container.querySelectorAll("[data-sparkle]");
    expect(stars.length).toBeGreaterThanOrEqual(1);
    expect(stars.length).toBeLessThanOrEqual(3);
  });

  it("draws the picture of each polaroid in a box of 100 px with rounded corners, on the palette's base", () => {
    render(bookends("page"));
    for (const polaroid of polaroids()) {
      const box = within(polaroid).getByTestId("bookends-picture");
      expect(box).toHaveClass("relative", "h-[100px]", "rounded-[3px]", "overflow-hidden", "bg-recap-base");
    }
  });

  // YouTube's hqdefault.jpg is 4:3 with its 16:9 picture between a black bar over it and one under it, each an eighth of the height. A box that is 16:9
  // or wider, filled by `object-cover`, crops the bars away; a taller one would show them as black stripes.
  it.each(MODES)("draws each picture in a box that is 16:9 or wider, so that the bars of a 4:3 thumbnail are cropped away, in the %s", (mode) => {
    for (const ctx of [month(), oneStream()]) {
      const { unmount } = render(bookends(mode, ctx));
      for (const polaroid of polaroids()) {
        const width = Number(/\bw-\[(\d+)px\]/.exec(polaroid.className)?.[1]);
        const padding = Number(/\bpx-(\d(?:\.5)?)\b/.exec(polaroid.className)?.[1]) * 4 * 2;
        const box = within(polaroid).getByTestId("bookends-picture");
        const height = Number(/\bh-\[(\d+)px\]/.exec(box.className)?.[1]);
        const ratio = (width - padding) / height;
        expect(ratio).toBeGreaterThanOrEqual(16 / 9);
        expect(ratio).toBeLessThan(2);
      }
      unmount();
    }
  });

  // What a picture does with a thumbnail, an avatar and a failure to load is StreamPicture's (stream-picture.test.tsx); a card gives it the right source.
  it("puts the thumbnail of a YouTube stream in each polaroid, and asks for it late on the page only", () => {
    for (const mode of MODES) {
      const { container, unmount } = render(bookends(mode));
      const pictures = [...container.querySelectorAll("img")];
      expect(pictures.map((picture) => picture.getAttribute("src"))).toEqual([
        "https://i.ytimg.com/vi/minaNov0001/hqdefault.jpg", "https://i.ytimg.com/vi/minaNov0030/hqdefault.jpg",
      ]);
      for (const picture of pictures) {
        if (mode === "page") expect(picture).toHaveAttribute("loading", "lazy");
        else expect(picture).not.toHaveAttribute("loading", "lazy");
      }
      unmount();
    }
  });

  it("draws the initial of a channel that has no avatar for a stream that has no thumbnail either", () => {
    const doc = yearDocument();
    doc.channel.avatar = null;
    const { container } = render(bookends("page", recapContext(doc)));
    expect(within(polaroids()[1]!).getByTestId("palette-avatar")).toHaveTextContent("汐");
    expect(container.querySelectorAll("img")).toHaveLength(1);
  });

  it("draws the avatar that the share panel put in the view in place of the address of the channel's", () => {
    const view = { ...bookendsView(recapContext()), avatar: "data:image/png;base64,AAAA" };
    render(<BookendsCard view={view} mode="story" />);
    expect(within(polaroids()[1]!).getByTestId("palette-avatar").querySelector("img")).toHaveAttribute("src", "data:image/png;base64,AAAA");
  });

  it("links a YouTube stream to its page and a Twitch stream to the channel, each in a new tab, on a target of 44 px", () => {
    render(bookends("page", recapContext()));
    const [first, last] = polaroids();
    const watch = within(first!).getByRole("link", { name: "看這一場" });
    expect(watch).toHaveAttribute("href", "https://www.youtube.com/watch?v=minaFirst01");
    const channel = within(last!).getByRole("link", { name: "前往 Twitch 頻道" });
    expect(channel).toHaveAttribute("href", "https://www.twitch.tv/mina_fictional");
    for (const link of [watch, channel]) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link.getAttribute("rel")).toContain("noopener");
      expect(link).toHaveClass("py-3", "-my-3");
      // The icon never gives way, so that the words and the icon are whole in the 180 px that a polaroid has.
      expect(link.querySelector("svg")).toHaveClass("shrink-0");
    }
  });

  it("leaves the link out of a Twitch stream when the channel has no Twitch page, rather than leave a dead one", () => {
    const doc = yearDocument();
    doc.channel.twitchUrl = null;
    render(bookends("page", recapContext(doc)));
    expect(screen.queryByRole("link", { name: "前往 Twitch 頻道" })).toBeNull();
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(["看這一場"]);
    expect(within(polaroids()[1]!).getByText("跨年倒數")).toBeInTheDocument();
  });

  // A title is clamped, so it holds nothing but text (Ruling R39), each number held to the character after it by glueUnits; it is the VTuber's
  // own words, so it is not balanced but kept from a last line of a character or two, and a run that cannot fit its line breaks where it must.
  // It has one line, as the mockup's has, since two polaroids with the link to each stream and two lines of title would not fit the 488 px that the
  // narrowest screen leaves a card; a card of one stream has the room for two.
  it.each(MODES)("sets a title as plain text under its clamp, one line, with the whole of it in `title`, in the %s", (mode) => {
    const doc = monthDocument();
    const words = "【雜談】12月的最後一天，24小時耐久，謝謝大家一整年的陪伴與支持";
    doc.first = { ...doc.first!, title: words };
    render(bookends(mode, recapContext(doc)));
    const title = within(polaroids()[0]!).getByText((_, element) => element?.getAttribute("title") === words);
    expect(title.textContent).toBe("【雜談】12⁠月的最後一天，24⁠小⁠時耐久，謝謝大家一整年的陪伴與支持");
    expect(title.childElementCount).toBe(0);
    expect(title).toHaveClass("line-clamp-1", "text-pretty", "wrap-anywhere");
  });

  it.each(MODES)("gives the title of a card of one stream two lines on the page and in the story, which have the room, and one in a post, in the %s", (mode) => {
    const doc = monthDocument();
    const words = "【雜談】12月的最後一天，24小時耐久，謝謝大家一整年的陪伴與支持";
    doc.first = { ...doc.first!, title: words };
    doc.last = doc.first;
    doc.totals.sessions = 1;
    render(bookends(mode, recapContext(doc)));
    const title = within(polaroids()[0]!).getByText((_, element) => element?.getAttribute("title") === words);
    expect(title).toHaveClass(mode === "post" ? "line-clamp-1" : "line-clamp-2", "text-pretty", "wrap-anywhere");
    expect(title.childElementCount).toBe(0);
  });

  it("sets the caption on one line, in 15 px, over a title in 12 px in the strong colour", () => {
    render(bookends("page"));
    const [first] = polaroids();
    const caption = within(first!).getByText("11/1 第一場");
    expect(caption).toHaveClass("block", "text-[15px]", "whitespace-nowrap");
    expect(within(first!).getByText("【早安】十一月第一場")).toHaveClass("text-[12px]", "text-recap-strong");
  });

  it("says the headline in two phrases that a line breaks between, as the spec's 「從 11/2<br>一路播到 11/29」, at 32 px", () => {
    render(bookends("page"));
    const headline = screen.getByRole("heading", { name: "從 11/1 一路播到 11/30" });
    expect(headline).toHaveClass("text-[32px]", ...HEADLINE.split(" "));
    expect([...headline.childNodes].map((node) => [node.nodeName, node.textContent])).toEqual([
      ["SPAN", "從 11/1"], ["#text", " "], ["SPAN", "一路播到 11/30"],
    ]);
    // Each phrase is a line of its own and is not broken inside: 「一路」 once ended a line on a dash (Task 20).
    for (const phrase of headline.children) expect(phrase).toHaveClass("block", "whitespace-pre");
  });

  it("keeps one stream's headline as text, which breaks after its comma and nowhere else", () => {
    render(bookends("page", oneStream()));
    const headline = screen.getByRole("heading", { name: "這個月的第一場，也是最後一場" });
    expect(headline.children).toHaveLength(0);
    expect(headline).toHaveClass("text-[32px]", ...HEADLINE.split(" "));
  });

  it("draws the headline in 30 to 40 px on the page and in the story, and small enough for one line in a post", () => {
    for (const mode of ["page", "story"] as const) {
      render(bookends(mode));
      expect(sizeOf(screen.getByRole("heading", { name: "從 11/1 一路播到 11/30" }))).toBe(32);
      cleanup();
    }
    render(bookends("post"));
    const post = screen.getByRole("heading", { name: "從 11/1 一路播到 11/30" });
    expect(post).toHaveClass("text-[24px]", "whitespace-nowrap");
    for (const phrase of post.children) expect(phrase).not.toHaveClass("block");
    cleanup();
    render(bookends("post", oneStream()));
    expect(screen.getByRole("heading", { name: "這個月的第一場，也是最後一場" })).toHaveClass("text-[20px]", "whitespace-nowrap");
  });

  it("draws the story as the page is, with the titles as text and nothing to press", () => {
    const { container } = render(bookends("story"));
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryByText("看這一場")).toBeNull();
    expect(container.querySelectorAll("a, button")).toHaveLength(0);
    expect(polaroids()).toHaveLength(2);
    expect(screen.getByText("【早安】十一月第一場")).toHaveClass("line-clamp-1");
    expect(byWholeText("中間還有 16 場")).toBeInTheDocument();
  });

  it("draws the post with the headline on one line, both polaroids smaller, and the titles on one line", () => {
    const { container } = render(bookends("post"));
    expect(container.querySelectorAll("a, button")).toHaveLength(0);
    for (const polaroid of polaroids()) {
      expect(polaroid).toHaveClass("w-[150px]");
      expect(within(polaroid).getByTestId("bookends-picture")).toHaveClass("h-[72px]");
    }
    expect(screen.getByText("【早安】十一月第一場")).toHaveClass("line-clamp-1");
    expect(screen.getByText("【晚安】月底雜談")).toHaveClass("line-clamp-1");
    expect(within(polaroids()[1]!).getByText("11/30 最後一場")).toBeInTheDocument();
    expect(byWholeText("中間還有 16 場")).toBeInTheDocument();
  });

  it("sizes the post below the story, the polaroid and its picture and its headline", () => {
    const story = render(bookends("story"));
    const storyWidth = Number(/w-\[(\d+)px\]/.exec(polaroids()[0]!.className)?.[1]);
    const storyHeight = Number(/h-\[(\d+)px\]/.exec(within(polaroids()[0]!).getByTestId("bookends-picture").className)?.[1]);
    const storyHeadline = sizeOf(screen.getByRole("heading"));
    story.unmount();
    render(bookends("post"));
    expect(Number(/w-\[(\d+)px\]/.exec(polaroids()[0]!.className)?.[1])).toBeLessThan(storyWidth);
    expect(Number(/h-\[(\d+)px\]/.exec(within(polaroids()[0]!).getByTestId("bookends-picture")?.className ?? "")?.[1])).toBeLessThan(storyHeight);
    expect(sizeOf(screen.getByRole("heading"))).toBeLessThan(storyHeadline);
  });

  it("keeps to the sizes of spec §12: nothing under 11 px on the page and in the story, and nothing under 10 px in a post", () => {
    for (const mode of MODES) {
      const { container, unmount } = render(bookends(mode, recapContext()));
      const sizes = sizesIn(container);
      expect(sizes.length).toBeGreaterThan(3);
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(mode === "post" ? 10 : 11);
      unmount();
    }
  });

  it.each(MODES)("is made of the palette's roles and the four fixed colours alone, with no bold, shadow, backdrop, blend or clipped gradient, in the %s", (mode) => {
    for (const ctx of [month(), recapContext(), oneStream()]) {
      const { container, unmount } = render(bookends(mode, ctx));
      expectOnlyRolesAndFixedColours(container);
      unmount();
    }
  });

  it("does not move, and has no table for a screen reader to take the room of", () => {
    const { container } = render(bookends("page"));
    expect(container.querySelector("[data-motion]")).toBeNull();
    expect(container.innerHTML).not.toMatch(/recap-stamp|recap-pop|animate-/);
    expect(container.querySelector("table, .sr-only")).toBeNull();
  });

  it("keeps clear of the words no card may carry, whatever the stream's title", () => {
    for (const mode of MODES) {
      const { container, unmount } = render(bookends(mode));
      const text = textsOf(container).join(" ");
      for (const word of BANNED_WORDS) expect(text).not.toContain(word);
      unmount();
    }
  });

  it("is on the light surface in the deck, for a month and for a year, and is the card the deck draws", () => {
    for (const ctx of [month(), recapContext()]) {
      const view = cardViews(ctx).find((candidate) => candidate.id === "bookends")!;
      expect(surfaceOf(view)).toBe("light");
      const { unmount } = render(<CardBody view={view} mode="page" ctx={ctx} />);
      expect(screen.getByTestId("bookends")).toBeInTheDocument();
      unmount();
    }
  });
});

// The highlight (spec §7.9, §10, §11, §12; Task 11): a month's one milestone, on the VTuber's own base colour. A lead says what day it was and whose
// it is, a medal with a ring of the sticker yellow carries the words, and the stream of that day is under it in a white panel, with the way to it
// on the page. The medal pops once when the card comes into view; an image draws it whole.
describe("the highlight card", () => {
  const month = () => recapContext(monthDocument());
  const SESSIONS: Highlight = { type: "crossed", kind: "sessions", value: 500, date: "2026-11-24", stream: monthDocument().summary.highlight!.stream! };
  const HOURS: Highlight = { ...SESSIONS, kind: "hours", value: 2000, date: "2026-08-03" } as Highlight;
  const ANNIVERSARY: Highlight = { type: "anniversary", date: "2026-11-20", years: 3, stream: null };
  const DEBUT: Highlight = { type: "debut", date: "2026-11-08", years: 0, stream: null };
  const ANNIVERSARY_DAY = youtube("minaAnni0001", "【週年】謝謝一路陪伴", "2026-11-20T12:00:00Z", "2026-11-20T14:00:00Z");
  const TWITCH_DAY = twitch("twitch:5001", "【雜談】Twitch 的一場", "2026-11-24T12:30:00Z", "2026-11-24T14:30:00Z");

  /** The card of the month whose summary holds this highlight, with the channel as the fixtures have it unless `change` says otherwise. */
  function cardOf(highlight: Highlight, mode: CardMode = "page", change: (doc: RecapDocument) => void = () => {}) {
    const doc = monthDocument();
    doc.summary.highlight = highlight;
    change(doc);
    return <HighlightCard view={highlightView(recapContext(doc))!} mode={mode} />;
  }
  const lead = () => screen.getByTestId("highlight-lead");
  const medal = () => screen.getByTestId("medal");

  it("shows the lead, the medal and the stream, with the way to it, on the page", () => {
    render(<HighlightCard view={highlightView(month())!} mode="page" />);
    expect(byWholeText("11/24 這場直播，")).toBeInTheDocument();
    expect(byWholeText("是汐月ミナ在 timeline 上的")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "第 500 場直播" })).toBeInTheDocument();
    expect(within(medal()).getByText("第")).toBeInTheDocument();
    expect(within(medal()).getByText("500")).toBeInTheDocument();
    expect(within(medal()).getByText("場直播")).toBeInTheDocument();
    const panel = screen.getByTestId("highlight-stream");
    expect(within(panel).getByText("【雜談】週二晚間閒聊")).toBeInTheDocument();
    expect(byWholeText("11/24 20:30 開播")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "看這一場" });
    expect(link).toHaveAttribute("href", "https://www.youtube.com/watch?v=minaCross01");
  });

  // The four kinds of spec §7.9: what is on the medal, and the lead. A word the kind has none of is not drawn.
  it.each([
    ["crossed sessions", SESSIONS, ["11/24 這場直播，", "是汐月ミナ在 timeline 上的"], "第 500 場直播", ["第", "500", "場直播"]],
    ["crossed hours", HOURS, ["8/3 這場直播，", "讓汐月ミナ在 timeline 上累計到"], "2,000 小時", [null, "2,000", "小時"]],
    ["anniversary", ANNIVERSARY, ["11/20，汐月ミナ"], "出道 3 週年", ["出道", "3", "週年"]],
    ["debut", DEBUT, ["11/8，汐月ミナ"], "出道", ["出道", null, null]],
  ] as const)("draws the %s medal and its lead", (_kind, highlight, lines, headline, [above, value, below]) => {
    render(cardOf(highlight));
    for (const line of lines) expect(byWholeText(line)).toBeInTheDocument();
    expect([...lead().children].map((line) => line.textContent)).toEqual(lines);
    expect(screen.getByRole("heading", { name: headline })).toBeInTheDocument();
    for (const [testId, words] of [["medal-above", above], ["medal-value", value], ["medal-below", below]] as const) {
      if (words === null) expect(within(medal()).queryByTestId(testId)).toBeNull();
      else expect(within(medal()).getByTestId(testId)).toHaveTextContent(words);
    }
  });

  it("shows the anniversary's stream only when the day had one", () => {
    const without = render(cardOf(ANNIVERSARY));
    expect(screen.queryByTestId("highlight-stream")).toBeNull();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.getByRole("heading", { name: "出道 3 週年" })).toBeInTheDocument();
    without.unmount();
    render(cardOf({ ...ANNIVERSARY, stream: ANNIVERSARY_DAY }));
    const panel = screen.getByTestId("highlight-stream");
    expect(within(panel).getByText("【週年】謝謝一路陪伴")).toBeInTheDocument();
    expect(byWholeText("11/20 20:00 開播")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "看這一場" })).toHaveAttribute("href", "https://www.youtube.com/watch?v=minaAnni0001");
  });

  it("shows the debut's stream only when the day had one", () => {
    const without = render(cardOf(DEBUT));
    expect(screen.queryByTestId("highlight-stream")).toBeNull();
    without.unmount();
    render(cardOf({ ...DEBUT, stream: ANNIVERSARY_DAY }));
    expect(screen.getByTestId("highlight-stream")).toBeInTheDocument();
  });

  it("draws the medal with a ring, a face and two ribbons, and has it pop", () => {
    render(cardOf(SESSIONS));
    expect(medal()).toHaveClass("recap-pop");
    expect(within(medal()).getAllByTestId("medal-ribbon")).toHaveLength(2);
    expect(within(medal()).getByTestId("medal-ring")).toHaveClass("bg-[#FDE68A]");
    expect(within(medal()).getByTestId("medal-face")).toHaveClass("bg-recap-light", "border-dashed", "border-recap-line");
  });

  it("pops the medal on the page and draws it whole in a share image", () => {
    const browser = stubBrowser();
    const ctx = month();
    const view = highlightView(ctx)!;
    const page = render(<CardBody view={view} mode="page" ctx={ctx} />);
    // The card has the watcher and the phase on its own root, and waits for the sixty percent that spec §10 asks for.
    const root = page.container.querySelector("[data-motion]")!;
    expect(root).toHaveAttribute("data-motion", "pending");
    expect(within(page.container).getByTestId("medal")).toHaveClass("recap-pop");
    // The image of the same view is its own card, with its own root and its own phase, and not inside the page's: a pending page card hides every
    // `.recap-pop` below it, and the image's medal must not be one of them (Ruling R12).
    const frame = render(
      <ShareFrame ctx={ctx} size="story" view={view}>
        <CardBody view={view} mode="story" ctx={ctx} />
      </ShareFrame>,
    );
    expect(frame.container.querySelectorAll("[data-motion]")).toHaveLength(1);
    expect(frame.container.querySelector("[data-motion]")).toHaveAttribute("data-motion", "still");
    const drawn = within(frame.container).getByTestId("medal");
    expect(drawn.closest("[data-motion='pending']")).toBeNull();
    // Whole: the ring, the face, both ribbons and every word are there, and nothing waits to play.
    expect(within(drawn).getAllByTestId("medal-ribbon")).toHaveLength(2);
    expect(within(drawn).getByTestId("medal-ring")).toBeInTheDocument();
    expect(drawn).toHaveTextContent("第500場直播");
    browser.seeAll();
    expect(root).toHaveAttribute("data-motion", "play");
    expect(frame.container.querySelector("[data-motion]")).toHaveAttribute("data-motion", "still");
    expect(frame.container.querySelector("a, button")).toBeNull();
  });

  it("draws the post image of the medal whole as well, whatever its page twin is doing", () => {
    stubBrowser();
    const ctx = month();
    const view = highlightView(ctx)!;
    render(<CardBody view={view} mode="page" ctx={ctx} />);
    const frame = render(
      <ShareFrame ctx={ctx} size="post" view={view}>
        <CardBody view={view} mode="post" ctx={ctx} />
      </ShareFrame>,
    );
    expect(frame.container.querySelector("[data-motion]")).toHaveAttribute("data-motion", "still");
    expect(within(frame.container).getByTestId("medal").closest("[data-motion='pending']")).toBeNull();
  });

  it("draws the medal at once for a reader who asked for less motion", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    const { container } = render(cardOf(SESSIONS));
    expect(container.querySelector("[data-motion]")).toHaveAttribute("data-motion", "still");
    expect(medal()).toHaveClass("recap-pop");
  });

  it("pops only the medal: nothing else of the card has a motion class", () => {
    const { container } = render(cardOf(SESSIONS));
    expect([...container.querySelectorAll(".recap-pop")]).toEqual([medal()]);
    expect(container.innerHTML).not.toMatch(/recap-stamp|animate-/);
  });

  it("puts no tilt and no offset on the medal, whose animation owns its transform", () => {
    const { container } = render(cardOf(SESSIONS));
    // Its own style names where it turns about (`transform-origin`) and no transform, and its classes name none.
    expect(medal().getAttribute("style")).not.toMatch(/(?:^|;)\s*transform:/);
    expect(medal().className).not.toMatch(/rotate|translate|scale/);
    expect(container.querySelectorAll(".recap-pop")).toHaveLength(1);
  });

  it("sets the lead at 18 px, in the headline's way of breaking, and each line of it on a line of its own", () => {
    render(cardOf(SESSIONS));
    expect(lead()).toHaveClass("text-[18px]", ...HEADLINE.split(" "));
    for (const line of lead().children) expect(line).toHaveClass("block");
    expect(lead().textContent).toBe("11/24 這場直播，是汐月ミナ在 timeline 上的");
  });

  // R25: the lead carries the VTuber's name, so it breaks by the headline's rule, which breaks a name at its own spaces, with nothing around the
  // name that lets a browser cut it between characters.
  it("keeps the name in the lead as plain text of the headline's rule, with no word-break of its own around it", () => {
    for (const highlight of [SESSIONS, HOURS, ANNIVERSARY, DEBUT]) {
      render(cardOf(highlight, "page", (doc) => { doc.channel.displayName = NAME_22; }));
      const named = [...lead().children].find((line) => line.textContent!.includes(NAME_22))!;
      expect(named).toBeTruthy();
      expect(lead().innerHTML).not.toMatch(/word-break|break-normal/);
      expect(lead()).toHaveClass(...HEADLINE.split(" "));
      cleanup();
    }
  });

  it("sizes the medal by the words it has: 230 px for a number of three characters, and larger for a thousand", () => {
    render(cardOf(SESSIONS));
    expect(medal()).toHaveStyle({ width: "230px" });
    cleanup();
    render(cardOf({ ...SESSIONS, value: 1000 }));
    expect(screen.getByRole("heading", { name: "第 1,000 場直播" })).toBeInTheDocument();
    expect(Number.parseFloat(medal().style.width)).toBeGreaterThan(230);
    cleanup();
    render(cardOf(HOURS));
    expect(Number.parseFloat(medal().style.width)).toBeGreaterThan(230);
  });

  it("draws the stream in a white panel of 14 px round, with its picture, when it began and its title", () => {
    render(cardOf(SESSIONS));
    const panel = screen.getByTestId("highlight-stream");
    expect(panel).toHaveClass("bg-white", "rounded-[14px]", "text-recap-ink");
    expect(within(panel).getByTestId("highlight-picture")).toBeInTheDocument();
    expect(byWholeText("11/24 20:30 開播")).toHaveClass("text-[12px]", "text-recap-strong", "text-balance");
    expect(within(panel).getByText("【雜談】週二晚間閒聊")).toHaveClass("text-[16px]");
  });

  it.each(MODES)("sets the title of the stream as plain text under its clamp, two lines or in a post one, with the whole of it in `title`, in the %s", (mode) => {
    const words = "【雜談】12月的最後一天，24小時耐久，謝謝大家一整年的陪伴與支持";
    render(cardOf(SESSIONS, mode, (doc) => { doc.summary.highlight = { ...SESSIONS, stream: { ...SESSIONS.stream!, title: words } } as Highlight; }));
    const title = within(screen.getByTestId("highlight-stream")).getByText((_, element) => element?.getAttribute("title") === words);
    expect(title.textContent).toBe("【雜談】12⁠月的最後一天，24⁠小⁠時耐久，謝謝大家一整年的陪伴與支持");
    expect(title.childElementCount).toBe(0);
    expect(title).toHaveClass(mode === "post" ? "line-clamp-1" : "line-clamp-2", "text-pretty", "wrap-anywhere");
  });

  // YouTube's hqdefault.jpg is 4:3 with its 16:9 picture between a black bar over it and one under it, each an eighth of the height. A box that is 16:9
  // or wider, filled by `object-cover`, crops the bars away; a taller one would show them as black stripes.
  it.each(MODES)("draws the picture of the stream in a box that is 16:9 or wider, so that the bars of a 4:3 thumbnail are cropped away, in the %s", (mode) => {
    render(cardOf(SESSIONS, mode));
    const box = screen.getByTestId("highlight-picture");
    const width = Number(/\bw-\[(\d+)px\]/.exec(box.className)?.[1]);
    const height = Number(/\bh-\[(\d+)px\]/.exec(box.className)?.[1]);
    expect(width / height).toBeGreaterThanOrEqual(16 / 9);
    expect(width / height).toBeLessThan(2);
  });

  // What a picture does with a thumbnail, an avatar and a failure to load is StreamPicture's (stream-picture.test.tsx); the card gives it the right source.
  it("puts the thumbnail of a YouTube stream in the panel, and asks for it late on the page only", () => {
    for (const mode of MODES) {
      const { container, unmount } = render(cardOf(SESSIONS, mode));
      const pictures = [...container.querySelectorAll("img")];
      expect(pictures).toHaveLength(1);
      expect(pictures[0]).toHaveAttribute("src", "https://i.ytimg.com/vi/minaCross01/hqdefault.jpg");
      if (mode === "page") expect(pictures[0]).toHaveAttribute("loading", "lazy");
      else expect(pictures[0]).not.toHaveAttribute("loading", "lazy");
      expect(within(screen.getByTestId("highlight-stream")).getByTestId("highlight-picture")).toBeInTheDocument();
      unmount();
    }
  });

  it("puts the avatar where a Twitch stream has no thumbnail, and links it to the channel", () => {
    const { container } = render(cardOf({ ...SESSIONS, stream: TWITCH_DAY }));
    const picture = screen.getByTestId("highlight-picture");
    expect(picture.querySelector("img")).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
    expect(within(picture).getByTestId("palette-avatar")).toBeInTheDocument();
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "前往 Twitch 頻道" })).toHaveAttribute("href", "https://www.twitch.tv/mina_fictional");
  });

  it("draws the avatar that the share panel put in the view in place of the address, and the initial of a channel with none", () => {
    const view = { ...highlightView(recapContext(monthDocument()))!, avatar: "data:image/png;base64,AAAA", stream: { ...highlightView(month())!.stream!, picture: { src: "data:image/png;base64,AAAA", kind: "avatar" as const } } };
    const drawn = render(<HighlightCard view={view} mode="story" />);
    expect(within(screen.getByTestId("highlight-picture")).getByTestId("palette-avatar").querySelector("img")).toHaveAttribute("src", "data:image/png;base64,AAAA");
    drawn.unmount();
    const bare = render(cardOf({ ...SESSIONS, stream: TWITCH_DAY }, "story", (doc) => { doc.channel.avatar = null; }));
    expect(within(screen.getByTestId("highlight-picture")).getByTestId("palette-avatar")).toHaveTextContent("汐");
    expect(bare.container.querySelectorAll("img")).toHaveLength(0);
  });

  it("links the stream under the panel, in a new tab, on a target of 44 px, on the page only", () => {
    render(cardOf(SESSIONS));
    const link = screen.getByRole("link", { name: "看這一場" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(link).toHaveClass("py-3", "-my-3", "text-surface-fg");
    expect(link.compareDocumentPosition(screen.getByTestId("highlight-stream")) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    for (const mode of ["story", "post"] as const) {
      cleanup();
      const { container } = render(cardOf(SESSIONS, mode));
      expect(container.querySelectorAll("a, button")).toHaveLength(0);
      expect(screen.queryByText("看這一場")).toBeNull();
    }
  });

  it("leaves the link out of a Twitch stream when the channel has no Twitch page, rather than leave a dead one", () => {
    render(cardOf({ ...SESSIONS, stream: TWITCH_DAY }, "page", (doc) => { doc.channel.twitchUrl = null; }));
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(within(screen.getByTestId("highlight-stream")).getByText("【雜談】Twitch 的一場")).toBeInTheDocument();
  });

  it("leaves out when it began for a stream whose start cannot be read, and keeps its title", () => {
    render(cardOf({ ...SESSIONS, stream: { ...SESSIONS.stream!, start: "not a time" } } as Highlight));
    expect(screen.queryByText(/開播/)).toBeNull();
    expect(within(screen.getByTestId("highlight-stream")).getByText("【雜談】週二晚間閒聊")).toBeInTheDocument();
  });

  it("draws two stars, one of the accent and one white, which the base colour of a palette cannot swallow, and lets a click through them", () => {
    for (const mode of MODES) {
      const { container, unmount } = render(cardOf(SESSIONS, mode));
      const stars = [...container.querySelectorAll<SVGElement>("[data-sparkle]")];
      expect(stars).toHaveLength(2);
      for (const star of stars) {
        expect(star).toHaveAttribute("aria-hidden", "true");
        expect(star).toHaveClass("pointer-events-none", "absolute");
        expect(star.getAttribute("style")).not.toMatch(/#FDE68A|#FBBF24|253,\s*230,\s*138|251,\s*191,\s*36/i);
      }
      expect(stars[0]!.getAttribute("style")).toMatch(/fill:\s*var\(--recap-accent\)/);
      expect(stars[1]!.getAttribute("style")).toMatch(/fill:\s*(?:#fff(?:fff)?|rgb\(255,\s*255,\s*255\))/i);
      unmount();
    }
  });

  it("lets a click through the ribbons, which are only for the eye and hang over the room of the panel", () => {
    render(cardOf(SESSIONS));
    for (const ribbon of within(medal()).getAllByTestId("medal-ribbon")) {
      expect(ribbon).toHaveAttribute("aria-hidden", "true");
      expect(ribbon).toHaveClass("pointer-events-none");
    }
  });

  it("draws the story as the page is, with nothing to press, and the post with the lead, a smaller medal and the title on one line", () => {
    const story = render(cardOf(SESSIONS, "story"));
    expect(medal()).toHaveStyle({ width: "230px" });
    expect(lead()).toHaveClass("text-[18px]");
    expect(byWholeText("11/24 20:30 開播")).toBeInTheDocument();
    expect(screen.getByText("【雜談】週二晚間閒聊")).toHaveClass("line-clamp-2");
    story.unmount();
    render(cardOf(SESSIONS, "post"));
    expect(Number.parseFloat(medal().style.width)).toBeLessThan(230);
    expect(lead()).toHaveClass("text-[15px]");
    expect(screen.getByText("【雜談】週二晚間閒聊")).toHaveClass("line-clamp-1");
    expect(screen.getAllByTestId("medal-ribbon")).toHaveLength(2);
  });

  it("keeps to the sizes of spec §12 and of §11: nothing under 11 px on the page and in the story, nothing under 10 px in a post", () => {
    for (const mode of MODES) {
      for (const highlight of [SESSIONS, HOURS, ANNIVERSARY, DEBUT, { ...ANNIVERSARY, stream: ANNIVERSARY_DAY }, { ...SESSIONS, value: 1000 }]) {
        const { container, unmount } = render(cardOf(highlight, mode));
        const sizes = [...sizesIn(container), ...styleSizesIn(container)];
        // The lead and the medal's words always have a size; a stream's panel adds its own.
        expect(sizes.length).toBeGreaterThan(highlight.stream ? 4 : 1);
        expect(Math.min(...sizes)).toBeGreaterThanOrEqual(mode === "post" ? 10 : 11);
        unmount();
      }
    }
  });

  it("gives the lead 18 px, the headline's range its due and the number of the medal 76 px or more on the page and in the story", () => {
    for (const mode of ["page", "story"] as const) {
      for (const highlight of [SESSIONS, { ...SESSIONS, value: 1000 }, HOURS, { ...HOURS, value: 5000 }]) {
        const { unmount } = render(cardOf(highlight, mode));
        expect(lead()).toHaveClass("text-[18px]");
        expect(Number.parseFloat(screen.getByTestId("medal-value").style.fontSize)).toBeGreaterThanOrEqual(76);
        unmount();
      }
    }
  });

  it.each(MODES)("is made of the palette's roles and the four fixed colours alone, with no bold, shadow, backdrop, blend or clipped gradient, in the %s", (mode) => {
    for (const highlight of [SESSIONS, HOURS, ANNIVERSARY, DEBUT, { ...ANNIVERSARY, stream: ANNIVERSARY_DAY }]) {
      const { container, unmount } = render(cardOf(highlight, mode));
      expectOnlyRolesAndFixedColours(container);
      unmount();
    }
  });

  it("has no sr-only table, which a bare one would make the card scroll for", () => {
    const { container } = render(cardOf(SESSIONS));
    expect(container.querySelector("table, .sr-only")).toBeNull();
  });

  it("keeps clear of the words no card may carry, in every kind and every mode", () => {
    for (const mode of MODES) {
      for (const highlight of [SESSIONS, HOURS, ANNIVERSARY, DEBUT]) {
        const { container, unmount } = render(cardOf(highlight, mode));
        const text = textsOf(container).join(" ");
        for (const word of BANNED_WORDS) expect(text).not.toContain(word);
        unmount();
      }
    }
  });

  it("is the card the deck draws for the highlight, on the base surface", () => {
    const ctx = month();
    const view = cardViews(ctx).find((candidate) => candidate.id === "highlight")!;
    expect(surfaceOf(view)).toBe("base");
    render(<CardBody view={view} mode="page" ctx={ctx} />);
    expect(screen.getByTestId("highlight")).toBeInTheDocument();
  });
});

// The medal that the highlight draws and that release 2's milestones card draws too (spec §7.9, §8.6): a ring, a light face with a dashed
// edge, and two ribbons, with up to three lines of words. It takes its look from the props: the colour of its ring and of its ribbons, and its size.
describe("the medal", () => {
  const draw = (props: Partial<ComponentProps<typeof Medal>> = {}) =>
    render(<Medal above="第" value="500" below="場直播" ring="yellow" ribbon="accent" size={230} {...props} />);
  const sizeOfStyle = (testId: string) => Number.parseFloat(screen.getByTestId(testId).style.fontSize);

  it("draws a ring of the sticker yellow round a light face, with a dashed edge of the palette's line colour, and ribbons of its accent", () => {
    draw();
    const medal = screen.getByTestId("medal");
    expect(within(medal).getByTestId("medal-ring")).toHaveClass("bg-[#FDE68A]", "rounded-full");
    expect(within(medal).getByTestId("medal-face")).toHaveClass("bg-recap-light", "border-dashed", "border-recap-line", "rounded-full", "text-recap-ink");
    for (const ribbon of within(medal).getAllByTestId("medal-ribbon")) expect(ribbon).toHaveClass("bg-recap-accent");
  });

  it("draws the other ring and the other ribbon for the card that asks for them", () => {
    draw({ ring: "line", ribbon: "yellow" });
    const medal = screen.getByTestId("medal");
    expect(within(medal).getByTestId("medal-ring")).toHaveClass("bg-recap-line");
    for (const ribbon of within(medal).getAllByTestId("medal-ribbon")) expect(ribbon).toHaveClass("bg-[#FDE68A]");
  });

  it("hangs the two ribbons under the ring, leaning away from each other, so that the ring covers their tops", () => {
    draw();
    const medal = screen.getByTestId("medal");
    const [left, right, ring] = [...medal.children];
    expect(left).toBe(within(medal).getAllByTestId("medal-ribbon")[0]);
    expect(right).toBe(within(medal).getAllByTestId("medal-ribbon")[1]);
    expect(ring).toBe(within(medal).getByTestId("medal-ring"));
    expect(left).toHaveStyle({ transform: "rotate(14deg)" });
    expect(right).toHaveStyle({ transform: "rotate(-14deg)" });
    // The ribbon's tail is notched, which a clip does, as the mockup's.
    expect(left!.getAttribute("style")).toMatch(/clip-path:\s*polygon\(/);
  });

  it("is as wide as its size, and draws the ring and the face to fit it, with the ribbons' room under them", () => {
    draw({ size: 230 });
    expect(screen.getByTestId("medal")).toHaveStyle({ width: "230px" });
    expect(screen.getByTestId("medal-ring")).toHaveStyle({ width: "230px", height: "230px", padding: "10px" });
    expect(screen.getByTestId("medal-face")).toHaveStyle({ borderWidth: "3px" });
    expect(Number.parseFloat(screen.getByTestId("medal").style.height)).toBeGreaterThan(230);
    cleanup();
    draw({ size: 150 });
    expect(screen.getByTestId("medal")).toHaveStyle({ width: "150px" });
    expect(screen.getByTestId("medal-ring")).toHaveStyle({ width: "150px", height: "150px" });
    expect(Number.parseFloat(screen.getByTestId("medal-ring").style.padding)).toBeLessThan(10);
  });

  it("puts its words in three lines of the mockup's sizes at 230 px: 18, 84 in the number font, and 22", () => {
    draw();
    expect(sizeOfStyle("medal-above")).toBe(18);
    expect(sizeOfStyle("medal-value")).toBe(84);
    expect(sizeOfStyle("medal-below")).toBe(22);
    expect(screen.getByTestId("medal-value")).toHaveClass("recap-num", "block", "text-recap-strong", "tabular-nums");
    for (const testId of ["medal-above", "medal-below"]) expect(screen.getByTestId(testId)).toHaveClass("block");
  });

  it("sets a longer number smaller and a shorter one larger, so that each fits the face", () => {
    const sizes = ["3", "10", "500", "1,000", "10,000"].map((value) => {
      draw({ above: null, value, below: "小時" });
      const size = sizeOfStyle("medal-value");
      cleanup();
      return size;
    });
    expect([...sizes].sort((a, b) => b - a)).toEqual(sizes);
    expect(new Set(sizes).size).toBeGreaterThan(3);
    expect(sizes[0]).toBeLessThanOrEqual(132);
  });

  it("scales its words with its size", () => {
    draw({ size: 150 });
    expect(sizeOfStyle("medal-value")).toBeLessThan(84);
    expect(sizeOfStyle("medal-above")).toBeLessThan(18);
    expect(sizeOfStyle("medal-above")).toBeGreaterThanOrEqual(11);
  });

  it("draws a word that stands alone as the medal's one big word, not the size of a caption, and no more than a headline's 40 px", () => {
    draw({ above: "出道", value: null, below: null });
    expect(sizeOfStyle("medal-above")).toBeGreaterThan(22);
    expect(sizeOfStyle("medal-above")).toBeLessThanOrEqual(40);
    expect(screen.queryByTestId("medal-value")).toBeNull();
    expect(screen.queryByTestId("medal-below")).toBeNull();
  });

  it("leaves a line out that it has no words for, and draws an empty face for none", () => {
    draw({ above: null, value: "2,000", below: null });
    expect(screen.queryByTestId("medal-above")).toBeNull();
    expect(screen.queryByTestId("medal-below")).toBeNull();
    expect(screen.getByTestId("medal-value")).toHaveTextContent("2,000");
    cleanup();
    draw({ above: null, value: null, below: null });
    expect(screen.getByTestId("medal-face")).toBeEmptyDOMElement();
  });

  it("takes the class of the card, so that the card can pop it, and keeps none of its own that moves", () => {
    draw({ className: "recap-pop" });
    expect(screen.getByTestId("medal")).toHaveClass("recap-pop", "relative");
    expect(screen.getByTestId("medal").className).not.toMatch(/animate-|rotate|scale/);
  });

  it("is only colour, with no shadow, backdrop, blend, clipped gradient or bold", () => {
    const { container } = draw();
    expectOnlyRolesAndFixedColours(container);
    cleanup();
    expectOnlyRolesAndFixedColours(draw({ ring: "line", ribbon: "yellow" }).container);
  });
});

describe("the summary card", () => {
  it("shows the identity, the hours, the boxes, the archetype, the badges, the address and the note, with its two links on the page", () => {
    render(<SummaryCard view={summaryView(recapContext())} mode="page" />);
    expect(screen.getByRole("heading", { name: "汐月ミナ的 2026" })).toBeInTheDocument();
    expect(byWholeText("YouTube 全年 · Twitch 10/1 起")).toBeInTheDocument();
    expect(screen.getByText("這一年一共播了")).toBeInTheDocument();
    expect(screen.getByText("512")).toBeInTheDocument();
    for (const [value, label] of [["182", "場直播"], ["168", "天有開台"], ["11.6", "小時的最長一場"]]) {
      expect(screen.getByText(value!)).toBeInTheDocument();
      expect(screen.getByText(label!)).toBeInTheDocument();
    }
    expect(screen.getByText("黃金時段 × 穩定")).toBeInTheDocument();
    for (const badge of ["500 小時", "開台 150 天", "連續 14 天", "歌回 50 場", "週年台", "累計 500 場"]) {
      expect(screen.getByText(badge)).toHaveClass("whitespace-nowrap");
    }
    expect(screen.getByText("timeline.oshi.tw/recap/2026/mina")).toBeInTheDocument();
    expect(screen.getByText("非官方統計 · 算到 2026/12/31")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "數字不對？" })).toHaveAttribute("href", "/recap/about#report");
    expect(screen.getByRole("link", { name: "統計方式" })).toHaveAttribute("href", "/recap/about");
  });

  it("sets the hours 72 px, black, with digits of one width", () => {
    render(<SummaryCard view={summaryView(recapContext())} mode="page" />);
    expect(screen.getByText("512")).toHaveClass("text-[72px]", "font-black", "tabular-nums");
  });

  it("gives the two links the size of a thumb", () => {
    render(<SummaryCard view={summaryView(recapContext())} mode="page" />);
    for (const name of ["數字不對？", "統計方式"]) expect(screen.getByRole("link", { name })).toHaveClass("py-3", "-my-3");
  });

  it.each(["story", "post"] as const)("draws the %s image with the same words and no link, the note among them", (mode) => {
    render(<SummaryCard view={summaryView(recapContext())} mode={mode} />);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryByText("統計方式")).toBeNull();
    expect(screen.queryByText("數字不對？")).toBeNull();
    expect(screen.getByText("非官方統計 · 算到 2026/12/31")).toBeInTheDocument();
    expect(screen.getByText("timeline.oshi.tw/recap/2026/mina")).toBeInTheDocument();
    expect(screen.getByText("512")).toBeInTheDocument();
    expect(screen.getByText("黃金時段 × 穩定")).toBeInTheDocument();
  });

  it("moves the hours to the top right in a post", () => {
    const page = render(<SummaryCard view={summaryView(recapContext())} mode="page" />);
    expect(within(screen.getByTestId("summary-head")).queryByText("512")).toBeNull();
    page.unmount();
    const story = render(<SummaryCard view={summaryView(recapContext())} mode="story" />);
    expect(within(screen.getByTestId("summary-head")).queryByText("512")).toBeNull();
    story.unmount();
    render(<SummaryCard view={summaryView(recapContext())} mode="post" />);
    expect(within(screen.getByTestId("summary-head")).getByText("512")).toBeInTheDocument();
    expect(screen.getByTestId("summary-hours")).toHaveClass("ml-auto");
  });

  // The review of Task 12: beside the hours the name had room for about six characters at 20 px, so a name of that length lost
  // 「的 2026」 to the clamp. The head of a post is sized so that a name of five characters and the year are on one line: the avatar and
  // the headline of the post card of the design, 36 px and 16 px, and an hours block of 105 px for a total such as 512 (the font has no
  // tabular figures, so a total of wider digits takes more). jsdom lays nothing out, so these are the sizes and the structure that give
  // it, and the browser harness of the report measures the lines.
  it("sizes the head of a post for a name of five characters and the year on one line", () => {
    const doc = yearDocument();
    doc.channel.displayName = "星見ひとみ";
    render(<SummaryCard view={summaryView(recapContext(doc))} mode="post" />);
    const head = screen.getByTestId("summary-head");
    expect(head.querySelector("img")!.parentElement).toHaveStyle({ width: "36px", height: "36px" });
    expect(head).toHaveClass("gap-2.5");
    const headline = screen.getByRole("heading", { name: "星見ひとみ的 2026" });
    expect(headline).toHaveClass("text-[16px]", "flex", "flex-wrap");
    // The name and the year are two parts of one wrapping row: side by side while they fit, the year under the name when they do not.
    expect([...headline.children].map((part) => part.textContent)).toEqual(["星見ひとみ", "的 2026"]);
    expect(screen.getByText("512")).toHaveClass("text-[46px]");
    expect(screen.getByTestId("summary-hours")).toHaveClass("flex-none", "ml-auto");
  });

  it("sets the hours of four digits smaller in a post, so that the name keeps its room", () => {
    const doc = yearDocument();
    doc.totals.minutes = 1620 * 60;
    render(<SummaryCard view={summaryView(recapContext(doc))} mode="post" />);
    expect(screen.getByText("1,620")).toHaveClass("text-[30px]");
  });

  // Ruling R40: the ring of the avatar is a wrapper in the same faint white, and no shadow (see the cover's).
  it.each([["page", 52], ["story", 52], ["post", 36]] as const)("rings the avatar of the %s summary (%d px) with a wrapper of 3 px, and draws no shadow", (mode, size) => {
    const { container } = render(<SummaryCard view={summaryView(recapContext())} mode={mode} />);
    const avatar = container.querySelector("img")!.parentElement!;
    expect(avatar).toHaveStyle({ width: `${size}px`, height: `${size}px` });
    const wrapper = avatar.parentElement!;
    expect(wrapper).toHaveClass("rounded-full", "bg-[rgba(255,255,255,0.10)]");
    expect(wrapper).toHaveStyle({ padding: "3px", margin: "-3px" });
    expect(container.innerHTML).not.toMatch(/shadow/i);
  });

  it("gives the page and the story a roomier head, with the year after the name in the same row", () => {
    for (const mode of ["page", "story"] as const) {
      const { unmount } = render(<SummaryCard view={summaryView(recapContext())} mode={mode} />);
      const head = screen.getByTestId("summary-head");
      expect(head.querySelector("img")!.parentElement).toHaveStyle({ width: "52px", height: "52px" });
      expect(head).toHaveClass("gap-3");
      expect(screen.getByRole("heading", { name: "汐月ミナ的 2026" })).toHaveClass("text-[22px]", "flex-wrap");
      unmount();
    }
  });

  // Found in the browser, which jsdom is not: in a post the hours block shrank beside a long identity and 「小時」 broke into two lines.
  it("never lets the hours of a post shrink, or the unit 「小時」 of any card break", () => {
    for (const mode of MODES) {
      const summary = render(<SummaryCard view={summaryView(recapContext())} mode={mode} />);
      expect(within(screen.getByTestId("summary-hours")).getByText("小時")).toHaveClass("whitespace-nowrap");
      if (mode === "post") expect(screen.getByTestId("summary-hours")).toHaveClass("flex-none");
      summary.unmount();
      const totals = render(<TotalsCard view={totalsView(recapContext())} mode={mode} />);
      expect(screen.getByText("小時")).toHaveClass("whitespace-nowrap");
      totals.unmount();
    }
  });

  // Review Focus 1: a 22-character display name must wrap to two lines at most. The review of Task 12 found the year clamped away
  // with it, so the clamp is the name's own and 「的 2026」 is the headline's other part, outside it.
  it("wraps a long name to two lines at most, in every mode, and never clamps the year away", () => {
    const doc = yearDocument();
    doc.channel.displayName = NAME_22;
    for (const mode of MODES) {
      const { unmount } = render(<SummaryCard view={summaryView(recapContext(doc))} mode={mode} />);
      const headline = screen.getByRole("heading", { name: `${NAME_22}的 2026` });
      expect(headline).toHaveClass("text-balance");
      expect(headline).toHaveAttribute("title", `${NAME_22}的 2026`);
      // In two blocks the headline is read with a space between them (found in the browser's accessibility tree): the label says it whole.
      expect(headline).toHaveAttribute("aria-label", `${NAME_22}的 2026`);
      const name = screen.getByText(NAME_22);
      expect(name).toHaveClass("line-clamp-2");
      expect(name.parentElement).toBe(headline);
      const period = byWholeText("的 2026");
      expect(period.parentElement).toBe(headline);
      expect(period.closest(".line-clamp-2")).toBeNull();
      unmount();
    }
  });

  // The review of Task 15, Ruling R39: snapdom puts the 「…」 of a clamp only on an element with nothing but text in it, so a name that
  // holds a number and its unit is held by a no-break space and not by a span, and the clamped name has no element inside it.
  // Ruling R43: the 「3 週年」 of a name is held to its number by a no-break space, and its two characters are held to each other by a
  // word joiner (U+2060), so that a clamped line cannot break between them. The title and the label of the heading are the plain words.
  it("holds the two characters of 「週年」 in the clamped name together, and keeps the title and the label plain", () => {
    const doc = yearDocument();
    doc.channel.displayName = "星見ミナ 3 週年紀念 / Mina 3rd Anniversary";
    const view = summaryView(recapContext(doc));
    for (const mode of MODES) {
      const { unmount } = render(<SummaryCard view={view} mode={mode} />);
      const heading = screen.getByRole("heading");
      const name = heading.querySelector<HTMLElement>(".line-clamp-2")!;
      expect(name.textContent).toBe("星見ミナ 3\u00a0週\u2060年紀念 / Mina 3rd Anniversary");
      expect(name.childElementCount).toBe(0);
      expect(heading).toHaveAttribute("title", view.headline);
      expect(heading).toHaveAttribute("aria-label", view.headline);
      expect(view.headline).toContain("3 週年紀念");
      expect(view.headline).not.toMatch(/[\u2060\u00a0]/);
      unmount();
    }
  });

  it("clamps the name as plain text, with a number in it held to its unit by a no-break space", () => {
    const doc = yearDocument();
    doc.channel.displayName = "星見ミナ 2 號機 / Mina Unit 2";
    for (const mode of MODES) {
      const { unmount } = render(<SummaryCard view={summaryView(recapContext(doc))} mode={mode} />);
      const name = screen.getByText("星見ミナ 2 號機 / Mina Unit 2");
      expect(name).toHaveClass("line-clamp-2");
      expect(name.childElementCount).toBe(0);
      expect(name.textContent).toBe("星見ミナ 2 號機 / Mina Unit 2");
      unmount();
    }
  });

  it("keeps the period of a month outside the clamp as well, with its numbers held to their units", () => {
    const doc = monthDocument();
    doc.channel.displayName = NAME_22;
    render(<SummaryCard view={summaryView(recapContext(doc))} mode="post" />);
    const period = byWholeText("的 2026 年 11 月");
    expect(period.closest(".line-clamp-2")).toBeNull();
    expect([...period.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["2026 年", "11 月"]);
  });

  // The review of Task 12, ruling R32: a month's headline may take two lines in a post, but it breaks only between the name and the
  // period, never inside 「的 2026 年 11 月」 (115 px at 16 px, which the name column holds: about 128 px at the narrowest). The period is one
  // nowrap piece, as jsdom shows it; the browser harness of the report measures that it sits on one line inside its column.
  it("holds the period of the headline whole in every mode, so that a line breaks only between the name and the period", () => {
    for (const [doc, period] of [[yearDocument(), "的 2026"], [monthDocument(), "的 2026 年 11 月"]] as const) {
      for (const mode of MODES) {
        const { unmount } = render(<SummaryCard view={summaryView(recapContext(doc))} mode={mode} />);
        const part = byWholeText(period);
        expect(part).toHaveClass("whitespace-nowrap");
        expect(part.parentElement).toBe(screen.getByRole("heading", { name: `汐月ミナ${period}` }));
        unmount();
      }
    }
  });

  it("holds the period whole under a long name as well, and leaves the name to wrap and clamp", () => {
    const doc = monthDocument();
    doc.channel.displayName = NAME_22;
    render(<SummaryCard view={summaryView(recapContext(doc))} mode="post" />);
    expect(byWholeText("的 2026 年 11 月")).toHaveClass("whitespace-nowrap");
    const name = screen.getByText(NAME_22);
    expect(name).toHaveClass("line-clamp-2");
    expect(name).not.toHaveClass("whitespace-nowrap");
  });

  // 「3 週年」 ends the anniversary a month's highlight tells, and 「11/18 出」 is held as well: a number, a space and a CJK character,
  // and a date is one number (Ruling R35).
  it("keeps the 「3 週年」 of an anniversary highlight whole", () => {
    const doc = monthDocument();
    doc.summary.highlight = { type: "anniversary", date: "2026-11-18", years: 3, stream: null };
    render(<SummaryCard view={summaryView(recapContext(doc))} mode="post" />);
    const sentence = byWholeText("11/18 出道 3 週年");
    expect(sentence).toHaveClass("text-balance");
    expect([...sentence.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["11/18 出", "3 週年"]);
  });

  it("draws two boxes when the year has no longest stream", () => {
    const doc = yearDocument();
    doc.summary.longest = null;
    render(<SummaryCard view={summaryView(recapContext(doc))} mode="page" />);
    expect(screen.getByText("場直播")).toBeInTheDocument();
    expect(screen.getByText("天有開台")).toBeInTheDocument();
    expect(screen.queryByText("小時的最長一場")).toBeNull();
  });

  it("leaves out the archetype and the badges a document does not have", () => {
    const doc = yearDocument();
    doc.archetype = null;
    doc.badges = null;
    render(<SummaryCard view={summaryView(recapContext(doc))} mode="page" />);
    expect(screen.queryByText("型態")).toBeNull();
    expect(screen.queryByText("成就")).toBeNull();
    expect(screen.getByText("512")).toBeInTheDocument();
  });

  // The review of Task 12, R31: the label is the one word 「型態」, over the archetype it names, 「黃金時段 × 穩定」.
  it("names the archetype and the badges, small, over what they hold", () => {
    render(<SummaryCard view={summaryView(recapContext())} mode="page" />);
    expect(screen.getByText("型態")).toBeInTheDocument();
    expect(screen.queryByText("直播型態")).toBeNull();
    expect(screen.getByText("成就")).toBeInTheDocument();
  });

  it("draws a month, with the two highlights as sentences in place of the third box", () => {
    render(<SummaryCard view={summaryView(recapContext(monthDocument()))} mode="page" />);
    expect(screen.getByRole("heading", { name: "汐月ミナ的 2026 年 11 月" })).toBeInTheDocument();
    expect(screen.getByText("這個月一共播了")).toBeInTheDocument();
    expect(screen.getByText("60")).toBeInTheDocument();
    expect(screen.getByText("18")).toBeInTheDocument();
    expect(screen.getByText("17")).toBeInTheDocument();
    expect(byWholeText("最長的一場 8.0 小時")).toBeInTheDocument();
    expect(byWholeText("11/24 是 timeline 上的第 500 場")).toBeInTheDocument();
    expect(screen.queryByText("型態")).toBeNull();
    expect(screen.queryByText("成就")).toBeNull();
    expect(screen.getByText("timeline.oshi.tw/recap/2026/mina?month=11")).toBeInTheDocument();
    expect(screen.getByText("非官方統計 · 算到 2026/11/30")).toBeInTheDocument();
  });

  it("balances the lines of text, and keeps every number with its unit", () => {
    render(<SummaryCard view={summaryView(recapContext(monthDocument()))} mode="page" />);
    const sentence = byWholeText("11/24 是 timeline 上的第 500 場");
    expect(sentence).toHaveClass("text-balance");
    // 「11/24 是」 is held as well: a number, a space and a CJK character, whatever the character is, and a date is one number (Ruling R35).
    expect([...sentence.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["11/24 是", "500 場"]);
    // The headline holds its period whole (R32), and the numbers inside it keep their own pairs.
    const headline = screen.getByRole("heading", { name: "汐月ミナ的 2026 年 11 月" });
    expect([...headline.querySelectorAll("span.whitespace-nowrap")].map((span) => span.textContent)).toEqual(["的 2026 年 11 月"]);
    expect([...headline.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["2026 年", "11 月"]);
  });
});

describe("the cards together", () => {
  const contexts = (): [string, RecapContext][] => [["the year", recapContext()], ["a month", recapContext(monthDocument())]];

  // UI §7.4: the story image shows what the page does, as plain text, and the post image never shows more than the story.
  it.each(Object.keys(CARDS))("shows the %s image no more than the page, and the post no more than the story", (id) => {
    for (const [, ctx] of contexts()) {
      const [page, story, post] = MODES.map((mode) => {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        const texts = textsOf(container);
        unmount();
        return texts;
      });
      expect(story!.filter((text) => !page!.includes(text))).toEqual([]);
      expect(post!.filter((text) => !story!.includes(text))).toEqual([]);
    }
  });

  it.each(Object.keys(CARDS))("never draws a link in the story or post image of %s", (id) => {
    for (const mode of ["story", "post"] as const) {
      const { container, unmount } = render(CARDS[id]!(recapContext(), mode));
      expect(container.querySelectorAll("a, button")).toHaveLength(0);
      unmount();
    }
  });

  // UI §12: a card speaks in the third person, never leans on the current year, and says nothing unfair to the VTuber.
  it.each(Object.keys(CARDS))("keeps the %s card clear of the words no card may carry", (id) => {
    for (const [, ctx] of contexts()) {
      for (const mode of MODES) {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        const text = textsOf(container).join(" ");
        for (const word of BANNED_WORDS) expect(text).not.toContain(word);
        unmount();
      }
    }
  });

  // The rule for line breaks: every headline and short line is balanced, so that none ends on a character or two. A line that cannot
  // wrap is one line already, the title of a stream is clamped and is the VTuber's own words, and the address breaks where it must.
  // What a browser then makes of the lines is measured in the task's report, which jsdom cannot do.
  it.each(Object.keys(CARDS))("balances every headline and short line of the %s card", (id) => {
    const isPlainText = (element: Element) =>
      Boolean(element.textContent?.trim()) && [...element.children].every((child) => child.matches("span.whitespace-pre") && child.children.length === 0);
    for (const [, ctx] of contexts()) {
      for (const mode of MODES) {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        const loose = [...container.querySelectorAll("h1, h2, p, figcaption")].filter(
          (element) => isPlainText(element) && !element.matches(".text-balance, .whitespace-nowrap, .break-words, p[title]"),
        );
        expect(loose.map((element) => element.textContent)).toEqual([]);
        unmount();
      }
    }
  });

  // An image of a card is captured from a stage that sits off the screen (UI §7.2), and a picture that waits to come near the screen
  // is never asked for there: its capture would find an empty box. So the page loads its pictures late, and an image at once. The
  // review of Task 12 found the avatars of the cover and the summary lazy in an image: every picture of every card is checked.
  const PICTURES: Record<string, number> = { cover: 1, tease: 1, totals: 0, bookends: 2, highlight: 1, summary: 1 };
  it.each(Object.keys(CARDS))("loads the pictures of the %s card late on the page, and at once in an image", (id) => {
    for (const mode of MODES) {
      const { container, unmount } = render(CARDS[id]!(recapContext(), mode));
      const pictures = [...container.querySelectorAll("img")];
      // The tease's post image is the question alone: it has no sticker.
      expect(pictures).toHaveLength(id === "tease" && mode === "post" ? 0 : PICTURES[id]!);
      for (const picture of pictures) {
        if (mode === "page") expect(picture).toHaveAttribute("loading", "lazy");
        else expect(picture).not.toHaveAttribute("loading", "lazy");
      }
      unmount();
    }
  });

  // DM Sans is loaded at 400, 500, 600, 700 and 900 (UI §11.4). The avatar is left out of the check: it is the site's own, shared
  // with every page that shows one, and it is hidden from a screen reader.
  it.each(Object.keys(CARDS))("sets no 800 weight in the %s card, which the site does not load", (id) => {
    for (const mode of MODES) {
      const { container, unmount } = render(CARDS[id]!(recapContext(), mode));
      const heavy = [...container.querySelectorAll("[class]")].filter(
        (element) => /font-extrabold|font-\[800\]/.test(element.getAttribute("class") ?? "") && !element.closest("[aria-hidden='true']"),
      );
      expect(heavy).toEqual([]);
      unmount();
    }
  });
});

describe("the card body", () => {
  it("draws the cover, the tease, the total hours, the first and last streams and the summary", () => {
    const ctx = recapContext();
    const cover = render(<CardBody view={coverView(ctx)} mode="page" ctx={ctx} />);
    expect(screen.getByRole("heading", { name: "2026 直播回顧" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "12 月" })).toBeInTheDocument();
    cover.unmount();
    const tease = render(<CardBody view={teaseView(ctx)} mode="page" ctx={ctx} />);
    expect(screen.getByRole("heading", { name: "2026 年，汐月ミナ 一共播了多久？" })).toBeInTheDocument();
    tease.unmount();
    const totals = render(<CardBody view={totalsView(ctx)} mode="page" ctx={ctx} />);
    expect(screen.getByRole("heading", { name: "512 小時" })).toBeInTheDocument();
    expect(byWholeText("等於不吃不睡，連續播了 21 天又 8 小時")).toBeInTheDocument();
    totals.unmount();
    const bookends = render(<CardBody view={bookendsView(ctx)} mode="page" ctx={ctx} />);
    expect(screen.getByRole("link", { name: "前往 Twitch 頻道" })).toBeInTheDocument();
    bookends.unmount();
    render(<CardBody view={summaryView(ctx)} mode="page" ctx={ctx} />);
    expect(screen.getByRole("link", { name: "統計方式" })).toBeInTheDocument();
  });

  it("passes the mode on to the card", () => {
    const ctx = recapContext();
    render(<CardBody view={coverView(ctx)} mode="story" ctx={ctx} />);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("draws every card of a year and of a month with a heading", () => {
    for (const ctx of [recapContext(), recapContext(monthDocument())]) {
      for (const view of cardViews(ctx)) {
        const { unmount } = render(<CardBody view={view} mode="page" ctx={ctx} />);
        expect(screen.getAllByRole("heading").length).toBeGreaterThan(0);
        unmount();
      }
    }
  });
});
