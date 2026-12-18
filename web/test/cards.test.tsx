import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import StreamCard, { ThumbnailFallback } from "@/app/components/StreamCard";
import MilestoneCard from "@/app/components/MilestoneCard";
import MilestoneList from "@/app/components/MilestoneList";
import { LooksContext } from "@/app/components/LooksContext";
import { NEUTRAL_PALETTE } from "@/app/components/look";
import { NO_LOOKS } from "@/lib/channel-looks";
import type { SnapshotStream } from "@/lib/types";
import { channel, NOW, VIVID } from "./fixtures/timeline";

// The cards of the timeline (site redesign §5.3, §7.7 and §7.8). jsdom lays nothing out and reads no stylesheet, so these tests pin what a card writes into
// the DOM: its class, which says its kind and so which roles of its VTuber's palette it takes, the palette it carries, and the words and numbers on it.
// What the classes make of the roles is in look-css.test.ts, and how it looks and breaks is proved in a browser.

const c01 = channel("c01", { group: "測試用團體" });

/** A card is drawn inside the page's context, which has the palette of c01 and none for any other VTuber. */
const inLooks = (ui: ReactElement) => render(<LooksContext.Provider value={{ ...NO_LOOKS, palettes: { c01: VIVID } }}>{ui}</LooksContext.Provider>);
/** The card that a render drew: its root. */
const root = (container: HTMLElement) => container.firstElementChild as HTMLElement;

const stream = (extra: Partial<SnapshotStream> = {}): SnapshotStream => ({
  videoId: "v1", channelId: "c01", title: "深夜雜談", thumbnail: null, url: "https://youtu.be/v1", ...extra,
});
const LIVE_SINCE = "2026-12-15T20:08:00+08:00";
const IN_HALF_AN_HOUR = "2026-12-15T21:00:00+08:00";
const ENDED = "2026-12-15T19:30:00+08:00";

describe("StreamCard", () => {
  it("renders a live stream as a link: who, what, how long it has run, and how many are watching", () => {
    const { container } = inLooks(<StreamCard kind="live" page="home" nowMs={NOW} channel={c01} stream={stream({ actualStart: LIVE_SINCE, concurrentViewers: 1234 })} />);
    expect(screen.getByText("c01")).toBeInTheDocument();
    expect(screen.getByText("深夜雜談")).toBeInTheDocument();
    expect(root(container)).toHaveTextContent("已播 22 分");
    expect(screen.getByText("1,234")).toBeInTheDocument();
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "https://youtu.be/v1");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    // The page draws the ring of a focused control, and a card asks for none of its own.
    expect(link.className).not.toMatch(/focus-visible|ring-|outline-/);
  });

  it("carries its VTuber's colours, and the house neutrals for a channel with no palette", () => {
    const { container } = inLooks(<StreamCard kind="upcoming" page="home" nowMs={NOW} channel={c01} stream={stream()} />);
    expect(root(container).style.getPropertyValue("--recap-base")).toBe(VIVID.base);
    expect(root(container).style.getPropertyValue("--recap-ink")).toBe(VIVID.ink);
    expect(root(container).style.getPropertyValue("--recap-light-dots")).not.toBe("");

    const other = inLooks(<StreamCard kind="upcoming" page="home" nowMs={NOW} channel={channel("c02")} stream={stream({ channelId: "c02" })} />);
    expect(root(other.container).style.getPropertyValue("--recap-base")).toBe(NEUTRAL_PALETTE.base);
    expect(root(other.container).style.getPropertyValue("--recap-ink")).toBe(NEUTRAL_PALETTE.ink);
  });

  it.each([
    ["live", "tl-card-live"],
    ["upcoming", "tl-card-ahead"],
    ["recent", "tl-card-past"],
  ] as const)("has the class of its kind and says which page it is on (%s)", (kind, kindClass) => {
    for (const page of ["home", "vtuber"] as const) {
      const { container, unmount } = inLooks(<StreamCard kind={kind} page={page} nowMs={NOW} channel={c01} stream={stream({ actualStart: LIVE_SINCE, scheduledStart: IN_HALF_AN_HOUR, actualEnd: ENDED })} />);
      expect(root(container)).toHaveClass("tl-card", kindClass, "tl-card-lift");
      expect(root(container)).toHaveAttribute("data-page", page);
      // The class gives the colour, the border and the radius, and is in no layer: nothing of those is asked for next to it.
      expect(root(container).className).not.toMatch(/\b(?:bg|border|rounded|text|shadow)-/);
      unmount();
    }
  });

  it("says how long a live stream has run, and has no status pill", () => {
    const { container } = inLooks(<StreamCard kind="live" page="home" nowMs={NOW} channel={c01} stream={stream({ actualStart: LIVE_SINCE })} />);
    expect(root(container)).toHaveTextContent("已播 22 分");
    // The digits are Nunito's, and 「22 分」 is held together.
    expect([...container.querySelectorAll(".tl-num")].map((digits) => digits.textContent)).toEqual(["22"]);
    expect(container.querySelector(".whitespace-pre")).toHaveTextContent("22 分");

    for (const kind of ["live", "upcoming", "recent"] as const) {
      const view = inLooks(<StreamCard kind={kind} page="home" nowMs={NOW} channel={c01} stream={stream({ actualStart: LIVE_SINCE, scheduledStart: IN_HALF_AN_HOUR, actualEnd: ENDED })} />);
      for (const pill of ["直播中", "預定開台", "已結束"]) expect(view.queryByText(pill)).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it("says 剛開始 under a minute, and 直播中 for a live stream with no start", () => {
    const { container } = inLooks(<StreamCard kind="live" page="home" nowMs={NOW} channel={c01} stream={stream({ actualStart: "2026-12-15T20:29:40+08:00" })} />);
    expect(root(container)).toHaveTextContent("剛開始");
    expect(root(container)).not.toHaveTextContent("已播");

    const unknown = inLooks(<StreamCard kind="live" page="home" nowMs={NOW} channel={c01} stream={stream({ actualStart: undefined })} />);
    expect(unknown.getByText("直播中")).toBeInTheDocument();
  });

  it("puts a LIVE sticker on a live thumbnail only", () => {
    const live = inLooks(<StreamCard kind="live" page="home" nowMs={NOW} channel={c01} stream={stream({ actualStart: LIVE_SINCE, thumbnail: "https://example.test/t.jpg" })} />);
    const sticker = screen.getByText("LIVE");
    // The base with its own text on it, over the thumbnail.
    expect(sticker).toHaveClass("bg-recap-base", "text-recap-on-base");
    expect(sticker.closest("a")).toBe(root(live.container));
    expect(sticker.parentElement!.querySelector("img")).not.toBeNull();
    // The dot pulses where motion is welcome and nowhere else.
    const dot = sticker.firstElementChild!;
    expect(dot).toHaveClass("motion-safe:animate-pulse");
    expect(dot.className.split(/\s+/)).not.toContain("animate-pulse");
    live.unmount();

    for (const kind of ["upcoming", "recent"] as const) {
      const view = inLooks(<StreamCard kind={kind} page="home" nowMs={NOW} channel={c01} stream={stream({ scheduledStart: IN_HALF_AN_HOUR, actualEnd: ENDED })} />);
      expect(view.queryByText("LIVE")).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it("names the VTuber on the home page and the platform on a VTuber page", () => {
    const home = inLooks(<StreamCard kind="upcoming" page="home" nowMs={NOW} channel={c01} stream={stream({ scheduledStart: IN_HALF_AN_HOUR })} />);
    expect(home.getByText("c01")).toBeInTheDocument();
    expect(home.queryByText("YouTube")).not.toBeInTheDocument();
    home.unmount();

    const page = inLooks(<StreamCard kind="upcoming" page="vtuber" nowMs={NOW} channel={c01} stream={stream({ scheduledStart: IN_HALF_AN_HOUR })} />);
    expect(page.getByText("YouTube")).toBeInTheDocument();
    expect(page.queryByText("c01")).not.toBeInTheDocument();
    page.unmount();

    // The platform is said once on a card: by the row on a VTuber's page, and by the Twitch line on the home page.
    const twitch = stream({ platform: "twitch", videoId: "twitch:1", categoryName: "Just Chatting", url: "https://www.twitch.tv/example" });
    const onPage = inLooks(<StreamCard kind="upcoming" page="vtuber" nowMs={NOW} channel={c01} stream={twitch} />);
    expect(onPage.getAllByText("Twitch")).toHaveLength(1);
    expect(onPage.queryByText("YouTube")).not.toBeInTheDocument();
    expect(onPage.getByText("Just Chatting")).toBeInTheDocument();
    expect(onPage.container).not.toHaveTextContent("Twitch ·");
    onPage.unmount();
    const onHome = inLooks(<StreamCard kind="upcoming" page="home" nowMs={NOW} channel={c01} stream={twitch} />);
    expect(onHome.container).toHaveTextContent("Twitch · Just Chatting");
    expect(onHome.container.textContent!.match(/Twitch/g)).toHaveLength(1);
  });

  // A VTuber's name is whole on its card. It was one line that an ellipsis cut (`truncate`), so a long name showed its first words and lost the rest: 「測試用名字 / A Ve…」 at 360 px. It wraps now, where it has a
  // space or a slash, and takes the balance that the site gives its other short text, so that a character or two does not stand alone on its last line; a word wider than the room breaks inside, as a last
  // resort, and does not run out of the card. jsdom lays out no line, so this pins the classes of the span and a browser proves where the lines break. The button of the picker keeps its ellipsis (in the
  // tests of the controls): it is in the bar that sticks to the top of the page, and a second line would make the bar taller.
  describe("the name of the VTuber on a card", () => {
    const LONG_NAME = "測試用名字 / A Very Long Test Name";
    const named = (name: string) => channel("c01", { name, group: "測試用團體" });

    it.each(["live", "upcoming", "recent"] as const)("wraps and is balanced, and nothing cuts it (%s)", (kind) => {
      inLooks(<StreamCard kind={kind} page="home" nowMs={NOW} channel={named(LONG_NAME)} stream={stream({ actualStart: LIVE_SINCE, scheduledStart: IN_HALF_AN_HOUR, actualEnd: ENDED })} />);
      const name = screen.getByText(LONG_NAME);
      expect(name.tagName).toBe("SPAN");
      // It may shrink below its words (`min-w-0`), so that it takes the room that the row gives it and wraps there, breaks inside a word that is wider than that room, and is balanced.
      expect(name).toHaveClass("min-w-0", "text-balance", "wrap-anywhere");
      // No ellipsis, no clamp, no box that clips and no line that is held: the name is the words as they were written.
      expect(name.className).not.toMatch(/truncate|text-ellipsis|text-clip|line-clamp|overflow-|whitespace-/);
      expect(name.textContent).toBe(LONG_NAME);
    });

    it("is held by no box that cuts, from the row to the card", () => {
      const { container } = inLooks(<StreamCard kind="upcoming" undated page="home" nowMs={NOW} channel={named(LONG_NAME)} stream={stream()} />);
      // The boxes that the name is in: the one with the avatar, the row, the column and the card.
      const holders: HTMLElement[] = [];
      for (let box = screen.getByText(LONG_NAME).parentElement; box && box !== container; box = box.parentElement) holders.push(box);
      expect(holders.at(-1)).toBe(root(container));
      for (const box of holders) expect(box.className, box.className).not.toMatch(/truncate|text-ellipsis|text-clip|line-clamp|overflow-/);
    });

    it("leaves the platform on a VTuber's page as it was, a short word on one line", () => {
      for (const [platform, word] of [["youtube", "YouTube"], ["twitch", "Twitch"]] as const) {
        const view = inLooks(<StreamCard kind="upcoming" page="vtuber" nowMs={NOW} channel={named(LONG_NAME)} stream={stream({ platform, scheduledStart: IN_HALF_AN_HOUR })} />);
        const label = view.getAllByText(word)[0]!;
        expect(label).toHaveClass("truncate");
        expect(label.className).not.toMatch(/text-balance|wrap-anywhere/);
        expect(view.queryByText(LONG_NAME)).not.toBeInTheDocument();
        view.unmount();
      }
    });
  });

  // The mockups write it as a line of its own under the row that names the VTuber: 「Twitch · Just Chatting」, in the second text size and the
  // card's own text colour, with no pill round the word.
  it("writes the Twitch line plain, as 「Twitch · category」 under the name row, in the card's second text size and colour", () => {
    const withCategory = stream({ platform: "twitch", videoId: "twitch:1", categoryName: "Just Chatting", scheduledStart: IN_HALF_AN_HOUR });
    const { container } = inLooks(<StreamCard kind="upcoming" page="home" nowMs={NOW} channel={c01} stream={withCategory} />);
    const category = screen.getByText("Just Chatting");
    expect(category).toHaveClass("tl-data");
    const line = category.closest(".text-xs") as HTMLElement;
    expect(line).toHaveTextContent(/^Twitch · Just Chatting$/);
    expect(line.textContent).toContain("·");
    // The size of the row's own words, 12 px and from 640 px 13.5 px, and no pill, and no colour: the card's text colour is the one it has.
    expect(line).toHaveClass("text-xs", "sm:text-[13.5px]");
    const written = [line, ...line.querySelectorAll("*")].map((element) => element.getAttribute("class") ?? "").join(" ");
    expect(written).not.toMatch(/(^|\s)(?:border|rounded|bg-|px-|py-)/);
    expect(written).not.toMatch(/\btext-(?:recap|\[(?:#|var|rgb))/);
    // It comes after the title, and after the whole row with the VTuber's name and the time.
    const title = screen.getByText("深夜雜談");
    const name = screen.getByText("c01");
    const time = [...root(container).querySelectorAll("span")].find((element) => element.textContent === "30 分鐘後")!;
    expect(title.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(name.compareDocumentPosition(time) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(time.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(line.contains(name) || line.contains(time)).toBe(false);
  });

  // A category may end in a number, 「Street Fighter 6」, and a line broke it before the number, which stood alone on the line below. The number is held to the word before it, as `NumberText` holds
  // a number to its unit: a `whitespace-pre` span, with the plain space of the text inside it. jsdom lays out no line, so this pins the span and the text, and a browser proves where the lines break.
  describe("the category of the Twitch line", () => {
    const categoryOf = (name: string, page: "home" | "vtuber" = "home") => {
      const { container } = inLooks(<StreamCard kind="upcoming" page={page} nowMs={NOW} channel={c01}
        stream={stream({ platform: "twitch", videoId: "twitch:1", categoryName: name, scheduledStart: IN_HALF_AN_HOUR })} />);
      return [...container.querySelectorAll(".tl-data")].find((element) => !element.classList.contains("tl-card-title")) as HTMLElement;
    };
    const held = (category: HTMLElement) => [...category.querySelectorAll(".whitespace-pre")].map((run) => run.textContent);

    it.each([
      ["Street Fighter 6", "Fighter 6"],
      ["Resident Evil 2", "Evil 2"],
      ["Left 4 Dead 2", "Dead 2"],
      // A name of one word and its number is held whole: it has no word before it to break after.
      ["Overwatch 2", "Overwatch 2"],
    ])("holds the number at the end of 「%s」 to the word before it, as 「%s」", (name, run) => {
      const category = categoryOf(name);
      expect(held(category)).toEqual([run]);
      // The text is the name as it was written, with plain spaces: nothing is added or taken, and no no-break space is put in.
      expect(category.textContent).toBe(name);
      expect(category.textContent).not.toMatch(/\u00A0/);
    });

    it("holds the number on a VTuber's page as well, where the category is the whole of the line", () => {
      const category = categoryOf("Street Fighter 6", "vtuber");
      expect(held(category)).toEqual(["Fighter 6"]);
      expect(category.textContent).toBe("Street Fighter 6");
    });

    it("holds nothing in a category that does not end in a number, whatever numbers stand in it", () => {
      for (const name of ["Just Chatting", "Left 4 Dead", "Pokémon Legends: Z-A", "7 Days to Die", "NBA 2K24"]) {
        const category = categoryOf(name);
        expect(held(category), name).toEqual([]);
        expect(category.textContent, name).toBe(name);
        expect(category.children, name).toHaveLength(0);
      }
    });

    it("holds nothing in a category that is only a number", () => {
      const category = categoryOf("2048");
      expect(held(category)).toEqual([]);
      expect(category.textContent).toBe("2048");
      expect(category.children).toHaveLength(0);
    });
  });

  it("writes 「Twitch」 alone on the home page when there is no category, and no line at all on a VTuber's page, which says Twitch in its row", () => {
    const bare = stream({ platform: "twitch", videoId: "twitch:1", scheduledStart: IN_HALF_AN_HOUR });
    const onHome = inLooks(<StreamCard kind="upcoming" page="home" nowMs={NOW} channel={c01} stream={bare} />);
    expect(onHome.getByText("Twitch").closest(".text-xs")).toHaveTextContent(/^Twitch$/);
    expect(onHome.container.textContent).not.toContain("·");
    onHome.unmount();

    const onPage = inLooks(<StreamCard kind="upcoming" page="vtuber" nowMs={NOW} channel={c01} stream={bare} />);
    expect(onPage.getAllByText("Twitch")).toHaveLength(1);
    expect(onPage.container.textContent!.match(/Twitch/g)).toHaveLength(1);
    expect(onPage.container.textContent).not.toContain("·");
  });

  it("tells when a scheduled stream starts, and leaves an undated stream's time out", () => {
    const dated = inLooks(<StreamCard kind="upcoming" page="home" nowMs={NOW} channel={c01} stream={stream({ scheduledStart: IN_HALF_AN_HOUR })} />);
    expect(root(dated.container)).toHaveTextContent("30 分鐘後");
    dated.unmount();

    // Undated by the rail's own reckoning, whatever the stream says: a start that is stale is no start.
    const undated = inLooks(<StreamCard kind="upcoming" undated page="home" nowMs={NOW} channel={c01} stream={stream({ scheduledStart: IN_HALF_AN_HOUR })} />);
    expect(root(undated.container)).not.toHaveTextContent("分鐘後");
    expect(undated.container.querySelector(".tl-num")).toBeNull();
    undated.unmount();

    const unscheduled = inLooks(<StreamCard kind="upcoming" undated page="home" nowMs={NOW} channel={c01} stream={stream()} />);
    expect(unscheduled.queryByText("即將開始")).not.toBeInTheDocument();
    expect(unscheduled.container.querySelector(".tl-num")).toBeNull();
  });

  it("keeps 即將開始 for a stream with no start that is not told to be undated", () => {
    inLooks(<StreamCard kind="upcoming" page="home" nowMs={NOW} channel={c01} stream={stream({ title: "歌枠" })} />);
    expect(screen.getByText("即將開始")).toBeInTheDocument();
  });

  it("shows the VTuber on dotted soft when there is no thumbnail", () => {
    const { container } = inLooks(<StreamCard kind="upcoming" page="home" nowMs={NOW}
      channel={channel("c01", { avatar: "https://example.test/avatar.png" })} stream={stream({ scheduledStart: IN_HALF_AN_HOUR, thumbnail: null })} />);
    const blank = container.querySelector(".tl-thumb-blank")!;
    expect(blank).not.toBeNull();
    // The avatar, ringed, in the middle of it, and no icon of a missing video.
    expect(blank.querySelector("img")).toHaveAttribute("src", "https://example.test/avatar.png");
    expect(blank.querySelector(".tl-avatar-ring")).not.toBeNull();
    expect(container.querySelector(".lucide-video-off")).toBeNull();
  });

  it("lets another card draw the same fallback, with an avatar of the size it asks for", () => {
    const { container } = inLooks(
      <div className="tl-card tl-card-ahead">
        <ThumbnailFallback channel={channel("c01", { avatar: "https://example.test/avatar.png" })} />
        <ThumbnailFallback channel={channel("c01", { avatar: "https://example.test/avatar.png" })} avatarSize={64} />
      </div>,
    );
    const [small, big] = [...container.querySelectorAll<HTMLElement>(".tl-thumb-blank .tl-avatar-ring")];
    expect([small!.style.width, big!.style.width]).toEqual(["34px", "64px"]);
    expect(container.querySelectorAll(".tl-thumb-blank")).toHaveLength(2);
  });

  it("shows the thumbnail when there is one, and the dotted soft when it fails to load", () => {
    const { container } = inLooks(<StreamCard kind="upcoming" page="home" nowMs={NOW} channel={c01} stream={stream({ scheduledStart: IN_HALF_AN_HOUR, thumbnail: "https://example.test/t.jpg" })} />);
    expect(container.querySelector(".tl-thumb-blank")).toBeNull();
    const picture = container.querySelector('img[src="https://example.test/t.jpg"]')!;
    expect(picture).toHaveAttribute("alt", "");
    fireEvent.error(picture);
    expect(container.querySelector(".tl-thumb-blank")).not.toBeNull();
    expect(container.querySelector('img[src="https://example.test/t.jpg"]')).toBeNull();
  });

  // YouTube's hqdefault.jpg is 480 by 360, and a 16:9 video's has a black band of 45 rows over its picture and one under it. `object-cover` crops nearly all of
  // them away, but the row at the box's edge still takes some of their black: a dark hairline along the top or the bottom of the thumbnail. Scaled by 1.03, the
  // picture showed none in Chromium or WebKit, at 2 and 3 device pixels to the CSS pixel, with the box moved by quarters of a device pixel; at 1.02 a band still
  // showed in the 104 by 59 box. The box's overflow and its rounded corners cut what the scale adds. jsdom lays nothing out, so this pins the classes.
  it("scales the thumbnail a little in its box, so that a letterboxed picture leaves no dark edge", () => {
    const { container } = inLooks(<StreamCard kind="upcoming" page="home" nowMs={NOW} channel={c01} stream={stream({ scheduledStart: IN_HALF_AN_HOUR, thumbnail: "https://example.test/t.jpg" })} />);
    const picture = container.querySelector('img[src="https://example.test/t.jpg"]')!;
    expect(picture).toHaveClass("scale-[1.03]", "object-cover");
    expect(picture.parentElement).toHaveClass("overflow-hidden");
  });

  it("sets the title and the Twitch category in the font of the data, which breaks where it must", () => {
    inLooks(<StreamCard kind="upcoming" page="home" nowMs={NOW} channel={c01}
      stream={stream({ platform: "twitch", videoId: "twitch:2", title: "一整串沒有空格的標題", categoryName: "Just Chatting", scheduledStart: IN_HALF_AN_HOUR })} />);
    expect(screen.getByText("一整串沒有空格的標題")).toHaveClass("tl-data", "tl-card-title");
    expect(screen.getByText("Just Chatting")).toHaveClass("tl-data");
  });

  // The title takes the balance of the site's short text at every width: a title of two lines has them as even as they can be, and a character or two does not stand alone on the last (real titles ended so on
  // 15 cards of the page at 360 px, and on 10 at 1280 px). It is a class of the title and no rule of `.tl-card-title`, which is the colour role of the card and is on the time of a live card as well, a
  // time that is no title and is not balanced. jsdom lays out no line, so this pins the class and a browser proves where the lines break.
  it.each(["live", "upcoming", "recent"] as const)("balances the title at every width (%s)", (kind) => {
    const { container } = inLooks(<StreamCard kind={kind} page="home" nowMs={NOW} channel={c01} stream={stream({ title: "一整串沒有空格的標題", actualStart: LIVE_SINCE, scheduledStart: IN_HALF_AN_HOUR, actualEnd: ENDED })} />);
    const title = screen.getByText("一整串沒有空格的標題");
    expect(title).toHaveClass("tl-data", "tl-card-title", "line-clamp-2", "text-balance");
    // One class for every width: a variant of it for 640 px and up would leave a phone's title as it was.
    expect(title.className.split(/\s+/).filter((name) => /text-(?:balance|pretty|wrap)/.test(name))).toEqual(["text-balance"]);
    // The time of a live card has the title's colour, and that is all it has of the title.
    for (const other of [...container.querySelectorAll(".tl-card-title")].filter((element) => element !== title)) expect(other.className).not.toMatch(/text-balance|text-pretty|text-wrap/);
  });

  it("titles a stream with no title 直播紀錄", () => {
    inLooks(<StreamCard kind="recent" page="home" nowMs={NOW} channel={c01} stream={stream({ title: "", actualEnd: ENDED })} />);
    expect(screen.getByText("直播紀錄")).toHaveClass("tl-data", "tl-card-title");
  });

  it("is no link when the stream has no address", () => {
    const { container } = inLooks(<StreamCard kind="recent" page="home" nowMs={NOW} channel={c01} stream={stream({ url: null, actualEnd: ENDED })} />);
    expect(root(container).tagName).toBe("ARTICLE");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("keeps the group's pill and the viewers for wide screens", () => {
    inLooks(<StreamCard kind="live" page="home" nowMs={NOW} channel={c01} stream={stream({ actualStart: LIVE_SINCE, concurrentViewers: 1234 })} />);
    expect(screen.getByText("測試用團體")).toHaveClass("hidden", "sm:inline");
    expect(screen.getByText("1,234").closest("div")).toHaveClass("hidden", "sm:flex");
  });

  it("has no column for the viewers when there are none to show", () => {
    const { container } = inLooks(<StreamCard kind="live" page="home" nowMs={NOW} channel={c01} stream={stream({ actualStart: LIVE_SINCE })} />);
    expect(container.querySelector(".sm\\:flex")).toBeNull();
  });

  it("shows Twitch history without a replay link and labels its estimated end", () => {
    const { container } = inLooks(<StreamCard kind="recent" page="home" nowMs={NOW} channel={c01}
      stream={stream({ platform: "twitch", videoId: "twitch:42", title: "開台時的標題", categoryName: "Just Chatting", url: null, channelUrl: "https://www.twitch.tv/example", actualStart: "2026-12-15T18:00:00+08:00", estimatedEnd: ENDED })} />);
    expect(screen.getByText("直播紀錄 · 無重播")).toBeInTheDocument();
    expect(screen.getByText("Just Chatting")).toBeInTheDocument();
    // The words of a stream with no replay are in the Twitch line, after the category.
    expect(screen.getByText("Just Chatting").closest(".text-xs")).toHaveTextContent("Twitch · Just Chatting直播紀錄 · 無重播");
    expect(root(container)).toHaveTextContent("約 1 小時前");
    expect(root(container)).toHaveTextContent("開台 2026-12-15 18:00（台北）");
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "前往 Twitch 頻道" })).toHaveAttribute("href", "https://www.twitch.tv/example");
    expect(container.querySelector("article")).not.toBeNull();
    expect(container.querySelector("a a")).toBeNull();
  });

  // The global rule is a target of 44 by 44 px. The link is a line of 11 px words, 12 px from 640 px, and its own box is that line: the page's ring is an outline 2 px out from the
  // box, and a box that was 44 px high, with a negative margin to take back the room, put the ring 14 px past the words, across the 開台 line above it and out of the card below it.
  // The 44 px are a pseudo-element, as the type tab's are: as wide as the link, which is 44 px wide at least, and centred on the words.
  it("makes 「前往 Twitch 頻道」 a target of 44 by 44 px with a pseudo-element, so that its box, and the page's ring round it, are the words alone", () => {
    for (const page of ["home", "vtuber"] as const) {
      const { unmount } = inLooks(<StreamCard kind="recent" page={page} nowMs={NOW} channel={c01}
        stream={stream({ platform: "twitch", videoId: "twitch:42", url: null, channelUrl: "https://www.twitch.tv/example", actualStart: "2026-12-15T18:00:00+08:00", estimatedEnd: ENDED })} />);
      const link = screen.getByRole("link", { name: "前往 Twitch 頻道" });
      expect(link).toHaveClass("relative", "min-w-11", "after:absolute", "after:inset-x-0", "after:top-1/2", "after:h-11", "after:-translate-y-1/2");
      // What the link asks for itself, without the variants (`after:`, `sm:`): no height, no margin to take back room, and no padding or border that would put the ring away from the words.
      const own = link.className.split(/\s+/).filter((token) => !token.includes(":"));
      expect(own.filter((token) => /^(?:-?m[ytb]?-|min-h-|h-|p[ytb]?-|border)/.test(token))).toEqual([]);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link.getAttribute("rel")).toContain("noopener");
      unmount();
    }
  });

  // 「開台 2026-12-15 18:00（台北）」 is wider than the column that a phone leaves a card, and a browser breaks it where its characters allow, between the clock and the full-width 「（」
  // as well: at 360, 375 and 390 px it put 「（台北）」 alone on a line of its own. The clock and the zone are one element that does not wrap, and the line breaks at the space before the clock.
  it("holds the clock of 「開台」 with 「（台北）」, so that a line breaks before the clock and never between the clock and the zone", () => {
    const { container } = inLooks(<StreamCard kind="recent" page="vtuber" nowMs={NOW} channel={c01}
      stream={stream({ platform: "twitch", videoId: "twitch:42", url: null, channelUrl: "https://www.twitch.tv/example", actualStart: "2026-12-15T18:00:00+08:00", estimatedEnd: ENDED })} />);

    const clock = screen.getByText("18:00");
    expect(clock).toHaveClass("tl-num");
    // The held element is `pre` and not `nowrap`, as the ones of NumberText are, and it holds the whole zone: no line breaks inside the 「（台北）」 either.
    const held = clock.parentElement!;
    expect(held).toHaveClass("whitespace-pre");
    expect(held.textContent).toBe("18:00（台北）");
    // The day is outside it, in Nunito as well, and a plain space is the place between them where the line may break: the line reads as it was written, with no no-break space.
    expect(screen.getByText("2026")).toHaveClass("tl-num");
    expect(held).not.toContainElement(screen.getByText("2026"));
    expect(held.parentElement!.textContent).toBe("開台 2026-12-15 18:00（台北）");
    expect(root(container).textContent).not.toContain("\u00a0");
  });

  it("links a live Twitch session directly to the channel", () => {
    inLooks(<StreamCard kind="live" page="home" nowMs={NOW} channel={c01}
      stream={stream({ platform: "twitch", videoId: "twitch:42", title: "Twitch live", url: "https://www.twitch.tv/example", actualStart: LIVE_SINCE })} />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "https://www.twitch.tv/example");
    expect(screen.queryByText("直播紀錄 · 無重播")).not.toBeInTheDocument();
  });

  it("writes no colour of its own but white, and no old token: the roles and the page's tokens do the rest", () => {
    const written = (container: HTMLElement) => [...container.querySelectorAll("[class]")].map((element) => element.getAttribute("class")).join(" ");
    for (const kind of ["live", "upcoming", "recent"] as const) {
      const { container, unmount } = inLooks(<StreamCard kind={kind} page="home" nowMs={NOW} channel={channel("c01", { avatar: "https://example.test/a.png", group: "測試用團體" })}
        stream={stream({ actualStart: LIVE_SINCE, scheduledStart: IN_HALF_AN_HOUR, actualEnd: ENDED, concurrentViewers: 5, thumbnail: "https://example.test/t.jpg" })} />);
      const classes = written(container);
      for (const hex of classes.matchAll(/#[0-9a-f]{3,8}\b/gi)) expect(hex[0].toUpperCase()).toBe("#FFFFFF");
      expect(classes).not.toMatch(/rgba?\(|\b(?:bg|text|border|fill|stroke)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|black)(?:-\d|\b)/);
      expect(classes).not.toMatch(/--(?:bg|text|border|accent)-|text-text-|glass/);
      unmount();
    }
  });
});

describe("MilestoneCard", () => {
  const anniversary = { channelId: "c01", type: "anniversary", date: "2026-12-15" } as const;
  const title = (container: HTMLElement) => container.querySelector(".tl-card-title")!;

  it("names the VTuber and the milestone, and counts down under it", () => {
    const { container } = inLooks(<MilestoneCard channel={c01} milestone={anniversary} debutYear={2024} nowMs={NOW} />);
    expect(title(container).textContent).toBe("c01 出道 2 週年");
    expect(screen.getByText("就是今天")).toBeInTheDocument();
    // The rail's day sticker says which day it is, so the card does not say the date.
    expect(root(container)).not.toHaveTextContent(/2026|12\/15/);
  });

  it("is a card of its own class, in its VTuber's colours and the house neutrals for a channel with no palette", () => {
    const { container } = inLooks(<MilestoneCard channel={c01} milestone={anniversary} debutYear={2024} nowMs={NOW} />);
    expect(root(container)).toHaveClass("tl-card", "tl-card-milestone");
    expect(root(container).className).not.toMatch(/\b(?:bg|border|rounded|text|shadow)-/);
    expect(root(container).style.getPropertyValue("--recap-base")).toBe(VIVID.base);

    const other = inLooks(<MilestoneCard channel={channel("c02")} milestone={{ ...anniversary, channelId: "c02" }} debutYear={2024} nowMs={NOW} />);
    expect(root(other.container).style.getPropertyValue("--recap-base")).toBe(NEUTRAL_PALETTE.base);
  });

  it("puts the years on an anniversary's medal and the icon on a debut's", () => {
    const years = inLooks(<MilestoneCard channel={c01} milestone={anniversary} debutYear={2024} nowMs={NOW} />);
    const medal = root(years.container).firstElementChild!;
    expect(medal).toHaveAttribute("aria-hidden", "true");
    expect(medal).toHaveClass("bg-recap-base", "text-recap-on-base");
    expect(medal.querySelector(".tl-num-big")).toHaveTextContent("2");
    expect(medal).toHaveTextContent("2週年");
    expect(medal.querySelector("svg")).toBeNull();
    years.unmount();

    for (const view of [
      <MilestoneCard key="debut" channel={c01} milestone={{ ...anniversary, type: "debut" }} nowMs={NOW} />,
      <MilestoneCard key="graduate" channel={c01} milestone={{ ...anniversary, type: "graduate" }} nowMs={NOW} />,
      // An anniversary whose years are not known has no number to put on it.
      <MilestoneCard key="unknown" channel={c01} milestone={anniversary} nowMs={NOW} />,
    ]) {
      const icon = inLooks(view);
      const plain = root(icon.container).firstElementChild!;
      expect(plain.querySelector("svg")).not.toBeNull();
      expect(plain.querySelector(".tl-num-big")).toBeNull();
      expect(plain.textContent).toBe("");
      icon.unmount();
    }
  });

  it("counts the days down, says 明天, and says nothing of a day that has passed", () => {
    const at = (date: string) => inLooks(<MilestoneCard channel={c01} milestone={{ ...anniversary, date }} debutYear={2024} nowMs={NOW} />);
    const soon = at("2026-12-18");
    expect(root(soon.container)).toHaveTextContent("還有 3 天");
    // The 2 of 「出道 2 週年」 and the 3 of 「還有 3 天」: the numbers are in Nunito wherever they stand.
    expect([...soon.container.querySelectorAll(".tl-num")].map((digits) => digits.textContent)).toEqual(["2", "3"]);
    soon.unmount();

    const tomorrow = at("2026-12-16");
    expect(tomorrow.getByText("明天")).toBeInTheDocument();
    tomorrow.unmount();

    const gone = at("2026-12-10");
    expect(title(gone.container).textContent).toBe("c01 出道 2 週年");
    expect(root(gone.container)).not.toHaveTextContent(/天|今/);
  });

  it("has the avatar on the right with a star of the VTuber's accent beside it", () => {
    const { container } = inLooks(<MilestoneCard channel={channel("c01", { avatar: "https://example.test/a.png" })} milestone={anniversary} debutYear={2024} nowMs={NOW} />);
    const star = container.querySelector("[data-sparkle]")!;
    expect(star.getAttribute("style")).toMatch(/fill:\s*var\(--recap-accent\)/);
    expect(star).toHaveAttribute("aria-hidden", "true");
    const avatar = container.querySelector("img")!;
    expect(avatar).toHaveAttribute("src", "https://example.test/a.png");
    // The avatar is after the words, and the star is next to it.
    expect(title(container).compareDocumentPosition(avatar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(avatar.closest(".tl-avatar-ring")!.parentElement).toBe(star.parentElement);
  });

  it("keeps the group's pill for wide screens", () => {
    inLooks(<MilestoneCard channel={c01} milestone={anniversary} debutYear={2024} nowMs={NOW} />);
    expect(screen.getByText("測試用團體")).toHaveClass("hidden", "sm:inline");
  });
});

describe("MilestoneList", () => {
  const milestoneItem = (channelId: string, name: string, type: "debut" | "anniversary", date: string) => ({
    kind: "milestone" as const,
    sortAt: 0,
    milestone: { channelId, type, date },
    channel: { ...c01, name },
  });

  it("gives each milestone its day, what it is, and how long until it", () => {
    inLooks(
      <MilestoneList
        upcoming
        nowMs={NOW}
        debutYears={new Map([["c01", 2023]])}
        items={[
          milestoneItem("c01", "琴音", "anniversary", "2026-12-15"),
          milestoneItem("c02", "Fenu", "debut", "2026-12-18"),
        ]}
      />,
    );

    const [today, later] = screen.getAllByRole("listitem");
    expect(today).toHaveTextContent("12/15");
    expect(today).toHaveTextContent("週二");
    expect(today).toHaveTextContent("琴音 出道 3 週年");
    expect(today).toHaveTextContent("就是今天");
    expect(later).toHaveTextContent("Fenu 出道");
    expect(later).toHaveTextContent("還有 3 天");
  });

  it("lists milestone cards under their dates", () => {
    inLooks(
      <MilestoneList
        upcoming
        nowMs={NOW}
        debutYears={new Map([["c01", 2023]])}
        items={[
          milestoneItem("c01", "琴音", "anniversary", "2026-12-15"),
          milestoneItem("c02", "Fenu", "debut", "2026-12-18"),
        ]}
      />,
    );

    const [today, later] = screen.getAllByRole("listitem");
    for (const row of [today!, later!]) {
      // The date column, then the card; and the card is the milestone card, in its VTuber's colours.
      expect(row.firstElementChild).toHaveTextContent(/^\d+\/\d+週./);
      expect(row.querySelector(".tl-card-milestone")).not.toBeNull();
      expect(row.firstElementChild!.compareDocumentPosition(row.querySelector(".tl-card-milestone")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect((today!.querySelector(".tl-card-milestone") as HTMLElement).style.getPropertyValue("--recap-base")).toBe(VIVID.base);
    expect((later!.querySelector(".tl-card-milestone") as HTMLElement).style.getPropertyValue("--recap-base")).toBe(NEUTRAL_PALETTE.base);
    // Today's date is picked out in the page's solid colours; another day's is not.
    expect(today!.firstElementChild).toHaveClass("bg-[var(--tl-solid-bg)]", "text-[var(--tl-solid-fg)]");
    expect(later!.firstElementChild!.className).not.toContain("--tl-solid-bg");
  });

  it("leaves the countdown off milestones already past", () => {
    inLooks(
      <MilestoneList
        upcoming={false}
        nowMs={NOW}
        debutYears={new Map()}
        items={[milestoneItem("c02", "Fenu", "anniversary", "2026-11-10")]}
      />,
    );

    expect(screen.getByRole("listitem")).toHaveTextContent("11/10");
    expect(screen.getByRole("listitem")).toHaveTextContent("出道週年");
    expect(screen.getByRole("listitem")).not.toHaveTextContent(/天/);
    // A day that has passed is not today's, whatever the list says it is.
    expect(screen.getByRole("listitem").firstElementChild!.className).not.toContain("--tl-solid-bg");
  });
});
