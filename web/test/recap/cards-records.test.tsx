import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { CardBody, type CardMode } from "@/app/components/recap/cards/CardBody";
import { LongestCard } from "@/app/components/recap/cards/LongestCard";
import { NightCard } from "@/app/components/recap/cards/NightCard";
import { surfaceOf } from "@/app/components/recap/surfaces";
import type { RecapContext } from "@/lib/recap/views/context";
import { cardViews } from "@/lib/recap/views/labels";
import { longestView, nightView } from "@/lib/recap/views/time";
import { monthDocument, recapContext, twitch, yearDocument } from "../fixtures/recap";
import { expectOnlyRolesAndFixedColours, sizeOf, sizesIn } from "./card-helpers";
import { byWholeText } from "./text-queries";

// The longest stream's and the late night's cards (spec §7.6, §7.7, §13), each in the three modes of UI §7.4: the page, and the story and post images,
// which show no tip, no table and no link. Every expected string is written out by hand from the spec and the fixture, 汐月ミナ's 2026 and her 2026-11.
// jsdom lays nothing out, so what a browser does with these classes (the balanced lines, the glued numbers) is shown in the task's screenshots and
// measurements, not here.

const MODES: CardMode[] = ["page", "story", "post"];
/** U+00A0 NO-BREAK SPACE and U+2060 WORD JOINER: what `glueUnits` writes at the space of a pair and between the two characters of a unit. */
const NBSP = "\u00a0";
const WJ = "\u2060";

beforeEach(() => {
  vi.spyOn(console, "error");
});

afterEach(() => {
  // What was logged is read before the spy is taken off, and checked after: a test that fails does not hand its spy to the next one.
  const errors = vi.mocked(console.error).mock.calls.map((call) => call.map(String).join(" "));
  vi.restoreAllMocks();
  // No React warning from any of these renders: a missing key, an unknown prop, a state update outside act().
  expect(errors).toEqual([]);
});

const longestCard = (mode: CardMode, ctx = recapContext()) => <LongestCard view={longestView(ctx)} mode={mode} />;
const nightCard = (mode: CardMode, ctx = recapContext()) => <NightCard view={nightView(ctx)!} mode={mode} />;

// The longest stream's card (spec §7.6, §11, §12, §14) is a number and a ticket on the soft surface: the hours of the longest stream, in the
// number font at the top of spec §12's range with 「小時」 on a tilted pill, and the stream as a ticket with its picture, its title, when it
// began and ended, a tear with two punches and a stub numbered by the day. It is drawn in the roles of the VTuber's palette, which a test can
// only read as the classes that name them: what the colours come to is shown in the task's screenshots, with the palettes of the trial deck.
describe("the longest stream's card", () => {
  const month = () => recapContext(monthDocument());
  const AVATAR = "https://yt3.ggpht.com/mina-fictional=s800";
  const THUMBNAIL = "https://i.ytimg.com/vi/minaLong001/hqdefault.jpg";
  const TWITCH_CHANNEL = "https://www.twitch.tv/mina_fictional";
  const ticketOf = () => screen.getByTestId("longest-ticket");
  const pictureOf = () => screen.getByTestId("longest-picture");
  /** The title of the stream in the ticket, which is the one paragraph that keeps the whole of it in `title`. */
  const titleOf = (container: HTMLElement) => container.querySelector<HTMLElement>("p[title]")!;
  /** The longest stream of a month, with its title and times changed. */
  function streamed(title: string, start = "2026-11-22T12:00:00Z", end = "2026-11-22T20:00:00Z") {
    const doc = monthDocument();
    doc.records!.longest = twitch("twitch:1101", title, start, end);
    return recapContext(doc);
  }

  it("shows the lead, the hours with their unit, and the ticket with the stream on it, on the page", () => {
    render(longestCard("page", month()));
    expect(byWholeText("11 月最長的一場，播了")).toBeInTheDocument();
    const heading = screen.getByRole("heading", { name: "8.0 小時" });
    expect(within(heading).getByText("8.0")).toBeInTheDocument();
    expect(within(heading).getByText("小時")).toBeInTheDocument();
    const ticket = ticketOf();
    expect(within(ticket).getByText("週日聊天台")).toBeInTheDocument();
    expect(byWholeText("11/22 20:00 開播，播到隔天 04:00")).toBeInTheDocument();
    expect(within(ticket).getByText("入場券")).toBeInTheDocument();
    expect(within(ticket).getByText("No.2026-11-22")).toBeInTheDocument();
  });

  it("reads a year's the same way", () => {
    render(longestCard("page"));
    expect(byWholeText("2026 年最長的一場，播了")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "11.6 小時" })).toBeInTheDocument();
    expect(within(ticketOf()).getByText("【耐久】唱到天亮")).toBeInTheDocument();
    expect(byWholeText("8/15 19:00 開播，播到隔天 06:36")).toBeInTheDocument();
    expect(within(ticketOf()).getByText("No.2026-08-15")).toBeInTheDocument();
  });

  it("sets the hours in the number font, in the ink, with the unit on a tilted pill of the palette's base", () => {
    render(longestCard("page", month()));
    const heading = screen.getByRole("heading", { name: "8.0 小時" });
    const number = within(heading).getByText("8.0");
    expect(number).toHaveClass("recap-num", "text-[132px]", "text-recap-ink", "tabular-nums");
    expect(number.className).not.toMatch(/font-(?:bold|black|semibold|extrabold)/);
    expect(within(heading).getByText("小時")).toHaveClass("-rotate-6", "rounded-full", "bg-recap-base", "text-recap-on-base", "whitespace-nowrap", "text-[24px]");
  });

  // Spec §12: the lead is 18 px, the big number 76 to 132, and the page's smallest text 11. The mockup's pill, 24 px, is a label of the number.
  it.each(["page", "story"] as const)("keeps to the sizes of spec §12 in the %s card, for the shortest number and the longest", (mode) => {
    for (const ctx of [month(), recapContext()]) {
      const { container, unmount } = render(longestCard(mode, ctx));
      const lead = container.querySelector("p")!;
      expect(sizeOf(lead)).toBe(18);
      const number = within(screen.getByRole("heading", { level: 2 })).getByText(/^\d+\.\d$/);
      expect(sizeOf(number)).toBeGreaterThanOrEqual(76);
      expect(sizeOf(number)).toBeLessThanOrEqual(132);
      for (const size of sizesIn(container)) expect(size).toBeGreaterThanOrEqual(11);
      unmount();
    }
  });

  it("sets a number of more characters smaller, so that it and its pill fit a 320 px line", () => {
    const sized = (ctx: RecapContext) => {
      const { unmount } = render(longestCard("page", ctx));
      const size = sizeOf(within(screen.getByRole("heading", { level: 2 })).getByText(/^\d+\.\d$/));
      unmount();
      return size;
    };
    const long = monthDocument(); long.records!.longest = { ...long.records!.longest, minutes: 105 * 60 + 12 };
    expect(sized(month())).toBeGreaterThan(sized(recapContext()));
    expect(sized(recapContext())).toBeGreaterThan(sized(recapContext(long)));
    expect(sized(recapContext(long))).toBeGreaterThanOrEqual(76);
  });

  // A 320 px screen leaves the card 280 px for its content, where a frame has 320. A number of four characters (「11.6」 to 「24.0」, every
  // stream of 10 hours or more) at 112 px and its pill ran 24 px past the area there, which scrolled sideways (measured at 320 x 640). Under 360
  // px the page sets it at the size of five characters; a frame is 360 px wide whatever the screen, so an image keeps its size.
  it.each(MODES)("sets a number of four characters a step smaller on a screen under 360 px only on the page, in the %s", (mode) => {
    render(longestCard(mode, recapContext()));
    const number = within(screen.getByRole("heading", { level: 2 })).getByText("11.6");
    if (mode === "page") expect(number).toHaveClass("text-[112px]", "max-[359px]:text-[92px]");
    else expect(number.className).not.toMatch(/max-\[/);
  });

  it("draws the ticket white and 18 px round, with a picture over a title, the times and a stub under a tear", () => {
    render(longestCard("page", month()));
    const ticket = ticketOf();
    expect(ticket).toHaveClass("bg-white", "rounded-[18px]", "overflow-hidden", "text-recap-ink");
    // The parts of the ticket, in the order they are read: the picture, the title, the times, the tear, and the stub.
    const order = [pictureOf(), within(ticket).getByText("週日聊天台"), byWholeText("11/22 20:00 開播，播到隔天 04:00"), screen.getByTestId("longest-tear"), within(ticket).getByText("入場券")];
    for (const [earlier, later] of order.slice(1).map((part, at) => [order[at]!, part] as const)) {
      expect(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(byWholeText("11/22 20:00 開播，播到隔天 04:00")).toHaveClass("text-[13px]", "text-recap-strong", "text-balance");
    expect(within(ticket).getByText("入場券")).toHaveClass("text-[14px]");
    expect(within(ticket).getByText("No.2026-11-22")).toHaveClass("recap-num-label", "text-[12px]", "text-recap-strong", "whitespace-nowrap");
  });

  // The mockup's dash is the colour of its punches and of its page (#CDC3FF), which is the palette's soft: the tear reads as one cut.
  it("tears the ticket along a dashed line of the palette's soft, with a punch cut out of each side in the surface's own colour", () => {
    render(longestCard("page", month()));
    const tear = screen.getByTestId("longest-tear");
    expect(tear).toHaveAttribute("aria-hidden", "true");
    expect(tear.children).toHaveLength(3);
    const [line, left, right] = [...tear.children];
    expect(line).toHaveClass("border-t-2", "border-dashed", "border-recap-soft");
    for (const punch of [left!, right!]) expect(punch).toHaveClass("h-5", "w-5", "rounded-full", "bg-surface-bg");
    expect(left).toHaveClass("-left-2.5");
    expect(right).toHaveClass("-right-2.5");
    // The punches go past the ticket's sides, and the ticket cuts them off: they cannot make the card scroll sideways.
    expect(ticketOf()).toHaveClass("overflow-hidden");
  });

  // What a picture does with a thumbnail, an avatar and a failure to load is StreamPicture's (stream-picture.test.tsx); the card gives it the right source.
  it("puts the avatar on a square of the palette's base for a Twitch stream, which has no thumbnail", () => {
    const { container } = render(longestCard("page", month()));
    const picture = pictureOf();
    expect(picture).toHaveClass("relative", "bg-recap-base", "rounded-[10px]", "overflow-hidden");
    expect(within(picture).getByTestId("palette-avatar").querySelector("img")).toHaveAttribute("src", AVATAR);
    expect(container.querySelectorAll("img")).toHaveLength(1);
  });

  it("puts the thumbnail of a YouTube stream there, and asks for it late on the page only", () => {
    const page = render(longestCard("page"));
    expect(pictureOf().querySelector("img")).toHaveAttribute("src", THUMBNAIL);
    expect(pictureOf().querySelector("img")).toHaveAttribute("loading", "lazy");
    expect(screen.queryByTestId("palette-avatar")).toBeNull();
    page.unmount();
    // An image of the card is drawn from a stage off the screen, where a late picture is never asked for.
    for (const mode of ["story", "post"] as const) {
      const { unmount } = render(longestCard(mode));
      expect(pictureOf().querySelector("img")).toHaveAttribute("src", THUMBNAIL);
      expect(pictureOf().querySelector("img")).not.toHaveAttribute("loading");
      unmount();
    }
  });

  it("draws the avatar that the share panel put in the view in place of the address, and the initial of a channel with none", () => {
    const inlined = "data:image/png;base64,AAAA";
    const swapped = render(<LongestCard view={{ ...longestView(month()), avatar: inlined }} mode="story" />);
    expect(pictureOf().querySelector("img")).toHaveAttribute("src", inlined);
    swapped.unmount();
    const none = monthDocument(); none.channel.avatar = null;
    const { container } = render(longestCard("story", recapContext(none)));
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(within(pictureOf()).getByText("汐")).toBeInTheDocument();
  });

  // Spec §7.6: the title is written whole, on two lines at most. The share image draws the 「…」 of a clamp only on an element with nothing
  // inside it but text, so the title is one text node, its numbers held to their units by no-break spaces and its pairs of
  // characters by word joiners (glueUnits), and the attribute that holds the whole of it is the VTuber's own words.
  it.each(MODES)("sets the title as plain text under its clamp, two lines or in a post one, with the whole of it in `title`, in the %s card", (mode) => {
    const { container } = render(longestCard(mode, streamed("【3 週年】耐久 8 小時，唱到天亮")));
    const title = titleOf(container);
    expect(title.getAttribute("title")).toBe("【3 週年】耐久 8 小時，唱到天亮");
    expect(title.textContent).toBe(`【3${NBSP}週${WJ}年】耐久 8${NBSP}小${WJ}時，唱到天亮`);
    expect(byWholeText("【3 週年】耐久 8 小時，唱到天亮")).toBe(title);
    expect(title.childElementCount).toBe(0);
    expect(title.childNodes).toHaveLength(1);
    expect(title).toHaveClass(mode === "post" ? "line-clamp-1" : "line-clamp-2", "text-pretty", "text-recap-ink", "wrap-anywhere");
    expect(title).toHaveClass(mode === "post" ? "text-[14px]" : "text-[16px]");
  });

  // A stream's title is the VTuber's own words, which are one run of characters with no space in it; held to a word it would never
  // break, so the title breaks like any text, and only a run that cannot fit its line is broken wherever it has to.
  it("lets the title break between any two characters, as the VTuber wrote it", () => {
    const { container } = render(longestCard("page", streamed("【遊戲】今天一定要破關！不破不睡")));
    const title = titleOf(container);
    expect(title.className).not.toMatch(/break-keep|whitespace-nowrap|truncate/);
  });

  it("links a Twitch stream to the channel, under the ticket, in a new tab, on a target of 44 px", () => {
    render(longestCard("page", month()));
    const link = screen.getByRole("link", { name: "前往 Twitch 頻道" });
    expect(link).toHaveAttribute("href", TWITCH_CHANNEL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(link).toHaveClass("-my-3", "py-3", "text-recap-strong");
    expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(ticketOf()).not.toContainElement(link);
    expect(ticketOf().compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("links a YouTube stream to its page", () => {
    render(longestCard("page"));
    const link = screen.getByRole("link", { name: "看這一場" });
    expect(link).toHaveAttribute("href", "https://www.youtube.com/watch?v=minaLong001");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("leaves the link out for a Twitch stream when the channel has no Twitch page, rather than leave a dead one", () => {
    const doc = monthDocument(); doc.channel.twitchUrl = null;
    render(longestCard("page", recapContext(doc)));
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("draws the ticket in the story with the title on two lines, and the post with it on one, and neither with a link", () => {
    for (const mode of ["story", "post"] as const) {
      const { container, unmount } = render(longestCard(mode, month()));
      expect(byWholeText("11 月最長的一場，播了")).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "8.0 小時" })).toBeInTheDocument();
      expect(within(ticketOf()).getByText("週日聊天台")).toBeInTheDocument();
      expect(byWholeText("11/22 20:00 開播，播到隔天 04:00")).toBeInTheDocument();
      expect(within(ticketOf()).getByText("No.2026-11-22")).toBeInTheDocument();
      expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
      expect(screen.queryByText(/前往 Twitch|看這一場/)).toBeNull();
      unmount();
    }
  });

  it("sizes the post below the story, the lead, the number and the ticket's picture all", () => {
    const measure = (mode: CardMode) => {
      const { container, unmount } = render(longestCard(mode, month()));
      const lead = sizeOf(container.querySelector("p")!);
      const number = sizeOf(within(screen.getByRole("heading", { level: 2 })).getByText("8.0"));
      const picture = Number(/h-\[(\d+)px\]/.exec(pictureOf().className)?.[1]);
      unmount();
      return { lead, number, picture };
    };
    const [story, post] = [measure("story"), measure("post")];
    expect(post.lead).toBeLessThan(story.lead);
    expect(post.number).toBeLessThan(story.number);
    expect(post.picture).toBeLessThan(story.picture);
    expect(measure("page")).toEqual(story);
  });

  it("keeps the post to 10 px or more, the least that a share image draws", () => {
    const { container } = render(longestCard("post", month()));
    for (const size of sizesIn(container)) expect(size).toBeGreaterThanOrEqual(10);
  });

  it("puts one to three stars on the card, of the palette's accent, which every surface shows", () => {
    for (const mode of MODES) {
      const { container, unmount } = render(longestCard(mode, month()));
      const stars = container.querySelectorAll<SVGElement>("[data-sparkle]");
      expect(stars.length).toBeGreaterThanOrEqual(1);
      expect(stars.length).toBeLessThanOrEqual(3);
      for (const star of stars) expect(star.getAttribute("style")).toMatch(/fill:\s*var\(--recap-accent\)/);
      unmount();
    }
  });

  // As on the night's card: what is only for the eye and out of the flow paints over what is not, and the link under the ticket is in the flow. The
  // star and the tear's dash and punches let a click through (jsdom cannot hit-test, so it is the class that is pinned).
  it.each(MODES)("lets a click through the star and the tear, which are only for the eye, in the %s card", (mode) => {
    const { container } = render(longestCard(mode, month()));
    const sparkles = container.querySelectorAll("[data-sparkle]");
    expect(sparkles.length).toBeGreaterThanOrEqual(1);
    for (const sparkle of sparkles) expect(sparkle).toHaveClass("pointer-events-none");
    const tear = screen.getByTestId("longest-tear");
    expect(tear).toHaveClass("pointer-events-none");
    // The dash and the punches take `pointer-events` from the tear.
    expect(tear.querySelectorAll(".absolute")).toHaveLength(3);
    for (const layer of tear.querySelectorAll(".absolute")) expect(layer.closest(".pointer-events-none")).toBe(tear);
  });

  it("does not move: its root has no motion phase, and no class that plays one", () => {
    const { container } = render(longestCard("page", month()));
    expect(container.querySelector("[data-motion]")).toBeNull();
    expect(container.innerHTML).not.toMatch(/recap-stamp|recap-pop|animate-/);
  });

  // The colours of the card are the roles of the palette, whatever the palette. The only colours it writes itself are the four that
  // every palette shares. Spec §12: no bold, and a share image has no shadow, no backdrop, no blend and no clipped gradient.
  it.each(MODES)("is made of the palette's roles and the four fixed colours alone, with no bold, shadow, backdrop, blend or clipped gradient, in the %s", (mode) => {
    for (const ctx of [month(), recapContext()]) {
      const { container, unmount } = render(longestCard(mode, ctx));
      expectOnlyRolesAndFixedColours(container);
      unmount();
    }
  });

  it("has no sr-only table, which a bare one would make the card scroll for", () => {
    const { container } = render(longestCard("page", month()));
    expect(container.querySelector("table")).toBeNull();
  });

  it("is the card the deck draws for the longest stream, on the soft surface", () => {
    const ctx = month();
    const view = cardViews(ctx).find((candidate) => candidate.id === "longest")!;
    expect(surfaceOf(view)).toBe("soft");
    render(<CardBody view={view} mode="page" ctx={ctx} />);
    expect(screen.getByTestId("longest-ticket")).toBeInTheDocument();
  });
});

// The late night's card (spec §5.6, §7.7, §11, §12) is the latest sign-off in the sky: a moon and stars in the VTuber's accent, a pill with the
// part of the day over the clock in big figures, and under them a city whose one lit window, in the sticker yellow, is the stream. The sky is
// the card's own surface, which the deck and a share frame both paint, and so is the city, in black over whatever sky it is: the card
// has the lit window and its windows, and what the stylesheet paints for the city is pinned in surfaces.test.ts.
describe("the late night's card", () => {
  const month = () => recapContext(monthDocument());
  const TWITCH_CHANNEL = "https://www.twitch.tv/mina_fictional";
  const windowOf = () => screen.getByTestId("night-window");
  /** The pill and the clock, which are the two halves of the heading. */
  const partsOf = () => {
    const heading = screen.getByRole("heading", { level: 2 });
    return { heading, day: heading.children[0]!, clock: heading.children[1]! };
  };
  /** The latest sign-off of a month, with its title and times changed. */
  function signedOff(title: string, start = "2026-11-22T12:00:00Z", end = "2026-11-22T20:00:00Z") {
    const doc = monthDocument();
    doc.records!.latestSignOff = twitch("twitch:1201", title, start, end);
    return recapContext(doc);
  }

  it("shows the lead, the part of the day over the clock, the stream in the lit window, and its link on the page", () => {
    render(nightCard("page", month()));
    expect(byWholeText("最晚的一次，播到")).toBeInTheDocument();
    const { heading, day, clock } = partsOf();
    expect(heading).toHaveAccessibleName("隔天半夜 4 點");
    expect(day).toHaveTextContent("隔天半夜");
    expect(clock).toHaveTextContent("4:00");
    expect(within(windowOf()).getByText("週日聊天台")).toBeInTheDocument();
    expect(byWholeText("11/22 20:00 開播")).toBeInTheDocument();
    expect(byWholeText("也是 11 月最長的一場")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "前往 Twitch 頻道" })).toHaveAttribute("href", TWITCH_CHANNEL);
  });

  it("reads a year's, whose latest sign-off is not its longest stream, with no sentence about the longest", () => {
    render(nightCard("page"));
    expect(partsOf().heading).toHaveAccessibleName("隔天清晨 6:20");
    expect(partsOf().day).toHaveTextContent("隔天清晨");
    expect(partsOf().clock).toHaveTextContent("6:20");
    expect(within(windowOf()).getByText("深夜聊天台")).toBeInTheDocument();
    expect(byWholeText("10/17 20:44 開播")).toBeInTheDocument();
    expect(screen.queryByText(/最長的一場/)).toBeNull();
    expect(within(windowOf()).queryByText(/也是/)).toBeNull();
  });

  it("says 「也是 2026 年最長的一場」 for a year whose latest sign-off is its longest stream", () => {
    const doc = yearDocument(); doc.records!.latestSignOff = { ...doc.records!.longest };
    render(nightCard("page", recapContext(doc)));
    expect(byWholeText("也是 2026 年最長的一場")).toBeInTheDocument();
  });

  // Spec §7.7's order wins over the mockup's: the part of the day is first, the clock under it. The mockup's pill is under the clock.
  it("puts the pill of the part of the day first and the clock after it", () => {
    render(nightCard("page", month()));
    const { day, clock } = partsOf();
    expect(day.compareDocumentPosition(clock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(byWholeText("最晚的一次，播到").compareDocumentPosition(day) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("outlines the part of the day in the sticker yellow, and sets the clock in it, in the number font", () => {
    render(nightCard("page", month()));
    const { day, clock } = partsOf();
    expect(day).toHaveClass("rounded-full", "border-[1.5px]", "border-[#FDE68A]", "text-[#FDE68A]", "text-[16px]", "whitespace-nowrap");
    expect(clock).toHaveClass("recap-num", "text-[#FDE68A]", "text-[132px]", "tabular-nums");
    expect(clock.className).not.toMatch(/font-(?:bold|black|semibold|extrabold)/);
  });

  // Spec §12: the lead is 18 px, the big number 76 to 132. The mockup's lead is 22 px and its window title 19, which spec §12 has no size for.
  it.each(["page", "story"] as const)("keeps to the sizes of spec §12 in the %s card, for a clock of four characters and of five", (mode) => {
    for (const ctx of [month(), signedOff("x", "2026-11-22T12:00:00Z", "2026-11-22T16:05:00Z")]) {
      const { container, unmount } = render(nightCard(mode, ctx));
      expect(sizeOf(container.querySelector("p")!)).toBe(18);
      expect(sizeOf(partsOf().clock)).toBeGreaterThanOrEqual(76);
      expect(sizeOf(partsOf().clock)).toBeLessThanOrEqual(132);
      for (const size of sizesIn(container)) expect(size).toBeGreaterThanOrEqual(11);
      unmount();
    }
  });

  it("sets a clock of five characters smaller than one of four, so that it fits a 320 px line", () => {
    const four = render(nightCard("page", month()));
    const sizeOfFour = sizeOf(partsOf().clock);
    four.unmount();
    render(nightCard("page", signedOff("x", "2026-11-22T12:00:00Z", "2026-11-22T16:05:00Z")));
    expect(partsOf().clock).toHaveTextContent("12:05");
    expect(sizeOf(partsOf().clock)).toBeLessThan(sizeOfFour);
  });

  it("paints the moon, the four stars of the sky and the sparkles in the palette's accent, for the eye only", () => {
    const { container } = render(nightCard("page", month()));
    const moon = screen.getByTestId("night-moon");
    expect(moon).toHaveAttribute("aria-hidden", "true");
    expect(moon).toHaveClass("fill-recap-accent");
    const sky = screen.getByTestId("night-stars");
    expect(sky).toHaveAttribute("aria-hidden", "true");
    expect(sky.children).toHaveLength(4);
    for (const star of sky.children) expect(star).toHaveClass("rounded-full", "bg-recap-accent");
    const sparkles = container.querySelectorAll<SVGElement>("[data-sparkle]");
    expect(sparkles.length).toBeGreaterThanOrEqual(1);
    expect(sparkles.length).toBeLessThanOrEqual(3);
    for (const sparkle of sparkles) expect(sparkle.getAttribute("style")).toMatch(/fill:\s*var\(--recap-accent\)/);
  });

  // The card has the whole of its area, so the lead, the pill and the clock sit as high as 6 px under the top of it, on the smallest screen
  // with a title of two lines, and as low as 117 px at 390 x 844 and lower on a taller screen, and a star has to be where none of them can be:
  // 57% across or more, where the lead (which ends two fifths across) and the pill are not, and either above the clock, whose top is 81 px down
  // at the highest, or at the right edge, which the clock does not reach. A star at the end of the lead's line was seen to read as a stop, and
  // one behind the clock shows in its digits.
  it("keeps the stars of the sky off the lead, the pill and the clock, whatever the room that the card has", () => {
    render(nightCard("page", month()));
    const SMALLEST_ROOT = 498;
    const stars = [...screen.getByTestId("night-stars").children].map((star) => {
      const top = /(?:^|\s)top-\[(\d+)(px|%)\]/.exec(star.className)!;
      const left = /(?:^|\s)left-\[(\d+)%\]/.exec(star.className)!;
      return { top: top[2] === "px" ? Number(top[1]) : (Number(top[1]) / 100) * SMALLEST_ROOT, left: Number(left[1]) };
    });
    expect(stars).toHaveLength(4);
    for (const { top, left } of stars) {
      expect(left, `${left}% across`).toBeGreaterThanOrEqual(57);
      expect(top < 81 || left >= 90, `${Math.round(top)} px down, ${left}% across`).toBe(true);
    }
  });

  // What is only for the eye is out of the flow, so it is positioned, and a positioned box paints over (and takes the click that is meant for) what is
  // not: the layer of the stars covers the whole card, and the link under the windows is in the flow. A click on the link was seen, in the browser,
  // to land on that layer. jsdom cannot hit-test, so the class is what is pinned: on each layer, and on every absolutely positioned element of the card,
  // which has it itself or is in a layer that has it (a star takes `pointer-events` from the layer of the stars).
  it.each(MODES)("lets a click through each layer that is only for the eye, so that the link under the windows can be pressed, in the %s card", (mode) => {
    const { container } = render(nightCard(mode, month()));
    expect(screen.getByTestId("night-stars")).toHaveClass("pointer-events-none");
    expect(screen.getByTestId("night-moon")).toHaveClass("pointer-events-none");
    expect(screen.getByTestId("night-glow")).toHaveClass("pointer-events-none");
    const sparkles = container.querySelectorAll("[data-sparkle]");
    expect(sparkles.length).toBeGreaterThanOrEqual(1);
    for (const sparkle of sparkles) expect(sparkle).toHaveClass("pointer-events-none");
    // The layer of the stars and its four stars, the moon, the two sparkles and the glow: nine, and no more is out of the flow.
    const layers = container.querySelectorAll(".absolute");
    expect(layers).toHaveLength(9);
    for (const layer of layers) expect(layer.closest(".pointer-events-none"), layer.getAttribute("class") ?? "").not.toBeNull();
  });

  it("draws the stream in a window of the sticker yellow, in a glow of it, with the title in the ink and the rest in the strong colour", () => {
    render(nightCard("page", month()));
    const panel = windowOf();
    expect(panel).toHaveClass("bg-[#FDE68A]", "rounded-[8px]", "text-recap-ink");
    // The glow is the light that the window gives, a block behind it that a reader of the screen skips.
    const glow = screen.getByTestId("night-glow");
    expect(glow).toHaveAttribute("aria-hidden", "true");
    expect(glow).toHaveClass("bg-[rgba(253,230,138,0.14)]", "rounded-[16px]");
    expect(glow.parentElement).toBe(panel.parentElement);
    expect(within(panel).getByText("週日聊天台")).toHaveClass("text-[18px]", "text-recap-ink");
    expect(byWholeText("11/22 20:00 開播")).toHaveClass("text-[14px]", "text-recap-strong", "text-balance");
    expect(byWholeText("也是 11 月最長的一場")).toHaveClass("text-[14px]", "text-recap-strong", "text-balance");
  });

  it.each(MODES)("sets the title of the stream as plain text under its clamp, two lines or in a post one, with the whole of it in `title`, in the %s card", (mode) => {
    const { container } = render(nightCard(mode, signedOff("【3 週年】耐久 8 小時，唱到天亮")));
    const title = container.querySelector<HTMLElement>("p[title]")!;
    expect(title.getAttribute("title")).toBe("【3 週年】耐久 8 小時，唱到天亮");
    expect(title.textContent).toBe(`【3${NBSP}週${WJ}年】耐久 8${NBSP}小${WJ}時，唱到天亮`);
    expect(title.childElementCount).toBe(0);
    expect(title).toHaveClass(mode === "post" ? "line-clamp-1" : "line-clamp-2", "text-pretty", "text-recap-ink", "wrap-anywhere");
    expect(title.className).not.toMatch(/break-keep|whitespace-nowrap|truncate/);
  });

  // The city is the sky's own paper (globals.css, pinned in surfaces.test.ts), for a card's content is cut off at the edge of its area and
  // cannot reach the edge of the page or the image. What the card does is stand on it: it has the whole of its area, with the lead and the
  // clock over the room that is left and the window and its windows under it, on the bottom.
  it("draws no city of its own, and stands the window on the bottom of its area, with the lead and the clock above it", () => {
    render(nightCard("page", month()));
    expect(screen.queryByTestId("night-skyline")).toBeNull();
    const root = screen.getByTestId("night");
    expect(root).toHaveClass("relative", "flex", "flex-1", "flex-col");
    const head = screen.getByTestId("night-head");
    const scene = screen.getByTestId("night-scene");
    // An automatic margin on each shares the room that is left between the top of the area, the heading and the window, and keeps the window
    // on the bottom, at the same height over the city whatever the screen or the title is.
    expect(head).toHaveClass("mt-auto");
    expect(scene).toHaveClass("mt-auto");
    expect(head.parentElement).toBe(root);
    expect(scene.parentElement).toBe(root);
    expect(head.compareDocumentPosition(scene) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(head).toContainElement(byWholeText("最晚的一次，播到"));
    expect(head).toContainElement(partsOf().heading);
    expect(head).not.toContainElement(windowOf());
    expect(scene).toContainElement(windowOf());
    expect(scene).toContainElement(screen.getByTestId("night-windows"));
    expect(scene).toContainElement(screen.getByRole("link", { name: "前往 Twitch 頻道" }));
  });

  // The link's tap target is 12 px past the link on each side, and past the card's own box that would make the area scroll: so the page's
  // card keeps 12 px under the link. An image has no link, and so nothing under its window.
  it("keeps 12 px under the link on the page, where its tap target hangs, and no padding in an image", () => {
    for (const [mode, padded] of [["page", true], ["story", false], ["post", false]] as const) {
      const { unmount } = render(nightCard(mode, month()));
      const root = screen.getByTestId("night");
      if (padded) expect(root).toHaveClass("pb-3");
      else expect(root.className).not.toMatch(/(?:^|\s)p[a-z]?-/);
      unmount();
    }
  });

  it("lights two of the ten windows of the city in the sticker yellow and leaves the others as faint as the sky lets them be", () => {
    render(nightCard("page", month()));
    const windows = screen.getByTestId("night-windows");
    expect(windows).toHaveAttribute("aria-hidden", "true");
    expect(windows.children).toHaveLength(10);
    const lit = [...windows.children].filter((window) => window.classList.contains("bg-[#FDE68A]"));
    const unlit = [...windows.children].filter((window) => window.classList.contains("bg-[rgba(255,255,255,0.08)]"));
    expect(lit).toHaveLength(2);
    expect(unlit).toHaveLength(8);
    for (const window of windows.children) expect(window).toHaveClass("rounded-[3px]");
  });

  it("links the stream under the window, in white, in a new tab, on a target of 44 px", () => {
    render(nightCard("page", month()));
    const link = screen.getByRole("link", { name: "前往 Twitch 頻道" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(link).toHaveClass("text-white", "-my-3", "py-3");
    expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(windowOf().compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(windowOf()).not.toContainElement(link);
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("links a YouTube stream to its page, and nothing when the channel has no Twitch page", () => {
    const doc = yearDocument(); doc.records!.latestSignOff = { ...doc.records!.longest };
    const youtube = render(nightCard("page", recapContext(doc)));
    expect(screen.getByRole("link", { name: "看這一場" })).toHaveAttribute("href", "https://www.youtube.com/watch?v=minaLong001");
    youtube.unmount();
    const none = monthDocument(); none.channel.twitchUrl = null;
    render(nightCard("page", recapContext(none)));
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("draws the story as the page is, and says 「也是 11 月最長的一場」 there too, since the image may be posted alone", () => {
    const { container } = render(nightCard("story", month()));
    expect(byWholeText("最晚的一次，播到")).toBeInTheDocument();
    expect(partsOf().heading).toHaveAccessibleName("隔天半夜 4 點");
    expect(within(windowOf()).getByText("週日聊天台")).toBeInTheDocument();
    expect(byWholeText("11/22 20:00 開播")).toBeInTheDocument();
    expect(byWholeText("也是 11 月最長的一場")).toBeInTheDocument();
    expect(screen.getByTestId("night-windows").children).toHaveLength(10);
    expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
  });

  // Spec §11: a post has the lead, the time, a lower sky and the title on one line, which is less than the story has.
  it("draws the post with the lead, the time, a lower sky and the title on one line, and nothing more", () => {
    const { container } = render(nightCard("post", month()));
    expect(byWholeText("最晚的一次，播到")).toBeInTheDocument();
    expect(partsOf().heading).toHaveAccessibleName("隔天半夜 4 點");
    expect(within(windowOf()).getByText("週日聊天台")).toHaveClass("line-clamp-1");
    expect(screen.queryByText(/開播/)).toBeNull();
    expect(screen.queryByText(/也是/)).toBeNull();
    // The sky is lower: one row of windows where the story has two.
    expect(screen.getByTestId("night-windows").children).toHaveLength(5);
    expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
  });

  it("sizes the post below the story, the lead and the clock both", () => {
    const measure = (mode: CardMode) => {
      const { container, unmount } = render(nightCard(mode, month()));
      const sizes = { lead: sizeOf(container.querySelector("p")!), clock: sizeOf(partsOf().clock) };
      unmount();
      return sizes;
    };
    const [story, post] = [measure("story"), measure("post")];
    expect(post.lead).toBeLessThan(story.lead);
    expect(post.clock).toBeLessThan(story.clock);
    expect(measure("page")).toEqual(story);
  });

  it("keeps the post to 10 px or more, the least that a share image draws", () => {
    const { container } = render(nightCard("post", month()));
    for (const size of sizesIn(container)) expect(size).toBeGreaterThanOrEqual(10);
  });

  it("does not move: its root has no motion phase, and no class that plays one", () => {
    const { container } = render(nightCard("page", month()));
    expect(container.querySelector("[data-motion]")).toBeNull();
    expect(container.innerHTML).not.toMatch(/recap-stamp|recap-pop|animate-/);
  });

  // The colours of the card are the roles of the palette and the fixed colours, and white or a fixed colour at a
  // reduced opacity, which is how the glow and the windows that are not lit are shaded. The black of the city is the sky's (globals.css), and the
  // card has none: a card that drew it again would be drawing a second city, inside its area.
  it.each(MODES)("is made of the palette's roles and the fixed colours alone, with no bold, shadow, backdrop, blend or clipped gradient, in the %s", (mode) => {
    for (const ctx of [month(), recapContext()]) {
      const { container, unmount } = render(nightCard(mode, ctx));
      expectOnlyRolesAndFixedColours(container, { shading: ["rgba(255,255,255,0.08)", "rgba(253,230,138,0.14)"] });
      unmount();
    }
  });

  it("has no sr-only table, which a bare one would make the card scroll for", () => {
    const { container } = render(nightCard("page", month()));
    expect(container.querySelector("table")).toBeNull();
  });

  it("is the card the deck draws for the late night, in the sky", () => {
    const ctx = month();
    const view = cardViews(ctx).find((candidate) => candidate.id === "night")!;
    expect(surfaceOf(view)).toBe("sky");
    render(<CardBody view={view} mode="page" ctx={ctx} />);
    expect(screen.getByTestId("night-window")).toBeInTheDocument();
  });
});
