import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SharePanel from "@/app/components/recap/SharePanel";
import { SHARE_SIZES } from "@/lib/recap/config";
import { inlinePicture, loadShareFonts, renderToPng, warmShareEngine } from "@/lib/recap/share-image";
import type { CardId } from "@/lib/recap/types";
import type { RecapContext } from "@/lib/recap/views/context";
import { cardViews, shareText } from "@/lib/recap/views/labels";
import { monthDocument, recapContext } from "../fixtures/recap";
import { GLOBALS_CSS, declarationsOf } from "./css";
import { expectNightFeedback } from "./night-feedback";
import { byWholeText } from "./text-queries";

// The share panel (UI §7.1, §7.2): a sheet, or a dialog on a wide screen, that draws the card as a story, a post or (the summary) a
// landscape image in a stage off the screen, shows what it drew, and shares, downloads or links it. jsdom draws nothing, so
// renderToPng and the fonts are stubbed, and these tests read what the panel hands them and what it does with the result.

vi.mock("@/lib/recap/share-image", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/recap/share-image")>()),
  renderToPng: vi.fn(),
  loadShareFonts: vi.fn(),
  warmShareEngine: vi.fn(),
  inlinePicture: vi.fn(),
}));

const ctx = recapContext();
const viewOf = (id: CardId, context: RecapContext = ctx) => cardViews(context).find((view) => view.id === id)!;
/** The fixture's avatar, and what inlinePicture gives for it: the first bytes of a JPEG as a data: URL. */
const AVATAR = "https://yt3.ggpht.com/mina-fictional=s800";
const AVATAR_DATA = "data:image/jpeg;base64,/9j/";
const TEXT = "汐月ミナ的 2026 直播回顧：最常在晚上 9 點開台 https://timeline.oshi.tw/recap/2026/mina#rhythm #2026直播回顧";

let urls = 0;
const created: string[] = [];

beforeEach(() => {
  urls = 0;
  created.length = 0;
  vi.mocked(loadShareFonts).mockResolvedValue(true);
  vi.mocked(inlinePicture).mockResolvedValue(AVATAR_DATA);
  vi.mocked(renderToPng).mockImplementation(async () => new Blob(["png"], { type: "image/png" }));
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    writable: true,
    value: vi.fn(() => {
      const url = `blob:share-${++urls}`;
      created.push(url);
      return url;
    }),
  });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: vi.fn() });
  vi.spyOn(console, "error");
});

afterEach(() => {
  cleanup();
  const errors = vi.mocked(console.error).mock.calls.map((call) => call.map(String).join(" "));
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.mocked(renderToPng).mockReset();
  vi.mocked(loadShareFonts).mockReset();
  vi.mocked(warmShareEngine).mockReset();
  vi.mocked(inlinePicture).mockReset();
  for (const name of ["share", "canShare"]) Reflect.deleteProperty(navigator, name);
  Reflect.deleteProperty(navigator, "clipboard");
  Reflect.deleteProperty(URL, "createObjectURL");
  Reflect.deleteProperty(URL, "revokeObjectURL");
  Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
  // No act() warning, no React error, no console noise from any of these tests; asserted last so that a failure here leaves the next test a clean slate.
  expect(errors).toEqual([]);
});

interface Options { card?: CardId; context?: RecapContext; position?: number; total?: number; settle?: boolean }

/**
 * Opens the panel. The panel starts drawing the story as it opens and shows it when it is done, which a test that only looks at the
 * dialog would otherwise leave to finish after it is over, outside act(). So it waits for that, unless the test is about the drawing:
 * `settle: false` leaves the first draw to the test, which holds it, fails it or waits for it itself. The avatar that the panel
 * fetches as it opens (inlinePicture) is let in either way, inside act(): the first draw starts once it has come.
 */
async function renderPanel({ card = "rhythm", context = ctx, position = 3, total = 12, settle = true }: Options = {}) {
  const onClose = vi.fn();
  const view = viewOf(card, context);
  const result = render(<SharePanel ctx={context} view={view} position={position} total={total} onClose={onClose} />);
  await act(async () => {});
  if (settle) await shareButton();
  return { onClose, view, ...result };
}

/** The button that shares, once the image it shares is there. */
async function shareButton() {
  const button = await screen.findByRole("button", { name: "分享圖片" });
  await waitFor(() => expect(button).toBeEnabled());
  return button;
}

/** The n-th image is drawn and shown: a test that starts a second draw waits for it, or its update would land after the test. */
async function drawn(count: number) {
  await waitFor(() => expect(created).toHaveLength(count));
}

/** A draw that does not come, for a test that looks at the panel before there is an image. */
function neverDrawn() {
  vi.mocked(renderToPng).mockImplementation(() => new Promise<Blob>(() => {}));
}

const stage = () => screen.getByTestId("share-stage");

function stubShare(share: (data: ShareData) => Promise<void>, canShare: (data: ShareData) => boolean = () => true) {
  Object.defineProperty(navigator, "share", { configurable: true, value: vi.fn(share) });
  Object.defineProperty(navigator, "canShare", { configurable: true, value: vi.fn(canShare) });
  return navigator.share as ReturnType<typeof vi.fn>;
}

describe("the dialog", () => {
  it("is a modal dialog named by its heading", async () => {
    await renderPanel();
    const dialog = screen.getByRole("dialog", { name: "分享這張卡" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(within(dialog).getByRole("heading", { name: "分享這張卡" })).toBeInTheDocument();
  });

  it("says which card it is, and which of how many", async () => {
    await renderPanel();
    expect(byWholeText("作息 · 第 3 張，共 12 張")).toBeInTheDocument();
  });

  // The review of Task 15: the site loads DM Sans in 400, 500, 600, 700 and 900, and the UI design says to use 900 where the
  // canvas has 800 (§11.4). The title is a heading of the night look, as the headline of a card is: 900.
  it("never sets a weight of 800, and its title is as heavy as the headlines of the cards", async () => {
    await renderPanel();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "分享這張卡" })).toHaveClass("font-black");
    const heavy = [dialog, ...dialog.querySelectorAll("[class]")].filter((element) => /font-extrabold|font-\[800\]/.test(element.getAttribute("class") ?? ""));
    expect(heavy.map((element) => element.outerHTML.slice(0, 80))).toEqual([]);
  });

  it("is the share sheet's color, a sheet on a phone and a dialog 420 px wide from 768 px", async () => {
    await renderPanel();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveClass("bg-[#1B1838]", "rounded-t-[24px]", "md:w-[420px]", "md:rounded-[24px]");
    expect(dialog).toHaveClass("share-sheet");
    // At the bottom of the screen on a phone, and in the middle of it from 768 px.
    expect(dialog.parentElement).toHaveClass("fixed", "inset-0", "items-end", "md:items-center");
  });

  it("is closed by 「關閉」, by Escape and by the backdrop", async () => {
    const user = userEvent.setup();
    const { onClose } = await renderPanel();
    await user.click(screen.getByRole("button", { name: "關閉" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(2);
    await user.click(screen.getByTestId("share-backdrop"));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("is not closed by a press on the dialog itself", async () => {
    const user = userEvent.setup();
    const { onClose } = await renderPanel();
    await user.click(screen.getByRole("heading", { name: "分享這張卡" }));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("focus", () => {
  it("moves into the dialog when it opens", async () => {
    await renderPanel();
    expect(screen.getByRole("dialog")).toHaveFocus();
  });

  it("stays inside: Tab from the last control goes to the first, and Shift+Tab from the dialog to the last", async () => {
    const user = userEvent.setup();
    await renderPanel();
    const dialog = screen.getByRole("dialog");
    const reachable = [...dialog.querySelectorAll<HTMLElement>("button, a[href]")].filter(
      (element) => !element.hasAttribute("disabled") && element.getAttribute("aria-disabled") !== "true",
    );
    const first = reachable[0]!;
    const last = reachable.at(-1)!;
    last.focus();
    await user.tab();
    expect(first).toHaveFocus();
    dialog.focus();
    await user.tab({ shift: true });
    expect(last).toHaveFocus();
  });

  // The night draws one ring (.recap-night :focus-visible, unlayered), so a ring of the panel's own would be a second one.
  it("draws no focus ring of its own", async () => {
    await renderPanel();
    for (const element of screen.getByRole("dialog").querySelectorAll("*")) {
      expect(element.getAttribute("class") ?? "").not.toMatch(/(^|\s)(focus|focus-visible|focus-within):/);
      expect(element.getAttribute("class") ?? "").not.toMatch(/(^|\s)ring(-|\s|$)/);
    }
  });

  it("makes every button and link at least 44 px high, and the round close button 44 px wide", async () => {
    await renderPanel();
    const dialog = screen.getByRole("dialog");
    for (const control of dialog.querySelectorAll("button, a")) {
      expect(control.getAttribute("class")).toMatch(/(^|\s)(min-h-11|min-h-12|h-11|h-12)(\s|$)/);
    }
    expect(screen.getByRole("button", { name: "關閉" })).toHaveClass("h-11", "w-11");
  });
});

describe("the sizes", () => {
  it("are a story and a post, in a radio group, with the story chosen", async () => {
    await renderPanel();
    const group = screen.getByRole("radiogroup", { name: "圖片尺寸" });
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((radio) => radio.getAttribute("aria-label") ?? radio.textContent)).toEqual(["限時動態", "貼文"]);
    expect(radios.map((radio) => radio.getAttribute("aria-checked"))).toEqual(["true", "false"]);
  });

  it("have a third one for the summary, 「橫式」", async () => {
    await renderPanel({ card: "summary" });
    const radios = within(screen.getByRole("radiogroup", { name: "圖片尺寸" })).getAllByRole("radio");
    expect(radios.map((radio) => radio.textContent)).toEqual(["限時動態", "貼文", "橫式"]);
  });

  it("say what each is for", async () => {
    const user = userEvent.setup();
    await renderPanel({ card: "summary" });
    expect(screen.getByText("1080 × 1920 · 限時動態")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "貼文" }));
    expect(screen.getByText("1080 × 1350 · IG、Threads、X 的貼文")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "橫式" }));
    // The landscape image is the collector's card's own design, and not the link preview's, so it says what it is and nothing more.
    expect(screen.getByText("1200 × 630 · 橫式")).toBeInTheDocument();
    expect(screen.queryByText(/連結預覽/)).toBeNull();
  });

  it("move with the arrow keys, as a radio group does", async () => {
    const user = userEvent.setup();
    await renderPanel({ card: "summary" });
    screen.getByRole("radio", { name: "限時動態" }).focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "貼文" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "貼文" })).toHaveFocus();
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(screen.getByRole("radio", { name: "限時動態" })).toHaveAttribute("aria-checked", "true");
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("radio", { name: "橫式" })).toHaveAttribute("aria-checked", "true");
  });

  it("leave only the chosen radio in the tab order", async () => {
    await renderPanel();
    expect(screen.getByRole("radio", { name: "限時動態" })).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("radio", { name: "貼文" })).toHaveAttribute("tabindex", "-1");
  });

  it("make each radio at least 44 px high", async () => {
    await renderPanel({ card: "summary" });
    for (const radio of screen.getAllByRole("radio")) expect(radio).toHaveClass("min-h-11");
  });
});

describe("the image", () => {
  // The drawing engine is not part of the page's script (share-image-engine.test.ts): the panel starts fetching it as it opens, in
  // the time that the fonts take, so that the first image is not waiting for a chunk.
  it("starts fetching the drawing engine as the panel opens, once", async () => {
    await renderPanel();
    expect(warmShareEngine).toHaveBeenCalledOnce();
  });

  it("is drawn in a stage off the screen that a screen reader and a tab key skip", async () => {
    await renderPanel();
    expect(stage()).toHaveAttribute("aria-hidden", "true");
    expect(stage()).toHaveClass("fixed", "left-[-10000px]");
  });

  it("is the card in the shape of a story, in the share frame", async () => {
    await renderPanel();
    const frame = stage().querySelector<HTMLElement>("[data-share-size='story'] > *")!;
    expect(frame).toHaveClass("h-[640px]", "w-[360px]");
    // Who it is is on top of the card, and the frame has no header over it any more.
    expect(within(stage()).getByTestId("share-identity")).toHaveTextContent("2026 直播回顧");
    expect(within(stage()).queryByTestId("share-header")).toBeNull();
    expect(within(stage()).getByRole("heading", { name: "最常在晚上 9 點開台", hidden: true })).toBeInTheDocument();
    expect(within(stage()).queryByTestId("chart-tip")).toBeNull();
  });

  it("is the card in the shape of a post when that is chosen, with the shorter frame", async () => {
    const user = userEvent.setup();
    await renderPanel();
    await user.click(screen.getByRole("radio", { name: "貼文" }));
    await drawn(2);
    expect(stage().querySelector<HTMLElement>("[data-share-size='post'] > *")).toHaveClass("h-[450px]", "w-[360px]");
  });

  // Spec §11: a share image is the card itself, on the surface that the card lies on, whichever size it is drawn in, with who it is on top. No card lies
  // on the night.
  it("is drawn on the surface of the card that is shared, in each size", async () => {
    const user = userEvent.setup();
    await renderPanel({ card: "totals" });
    const [node] = vi.mocked(renderToPng).mock.calls[0]!;
    expect(node).toHaveClass("recap-surface-base");
    await user.click(screen.getByRole("radio", { name: "貼文" }));
    await drawn(2);
    const frames = [...stage().querySelectorAll<HTMLElement>("[data-share-size] > *")];
    expect(frames).toHaveLength(2);
    for (const frame of frames) {
      expect(frame).toHaveClass("recap-surface-base");
      expect(frame).not.toHaveClass("recap-night");
      expect(within(frame).getByTestId("share-identity")).toBeInTheDocument();
    }
  });

  it("is the summary on its own surface in the landscape too, with no identity row or foot", async () => {
    const user = userEvent.setup();
    await renderPanel({ card: "summary" });
    await user.click(screen.getByRole("radio", { name: "橫式" }));
    await drawn(2);
    const frames = [...stage().querySelectorAll<HTMLElement>("[data-share-size] > *")];
    expect(frames).toHaveLength(2);
    for (const frame of frames) expect(frame).toHaveClass("recap-surface-light");
    expect(within(stage()).queryByTestId("share-identity")).toBeNull();
    expect(within(stage()).queryByTestId("share-footer")).toBeNull();
  });

  it("is the landscape of the summary when that is chosen", async () => {
    const user = userEvent.setup();
    await renderPanel({ card: "summary" });
    await user.click(screen.getByRole("radio", { name: "橫式" }));
    await drawn(2);
    expect(within(stage()).getByTestId("share-landscape")).toBeInTheDocument();
    const [, size] = vi.mocked(renderToPng).mock.calls[1]!;
    expect(size).toEqual(SHARE_SIZES.landscape);
  });

  it("is drawn at the size of the image that was chosen, from the frame's own node", async () => {
    await renderPanel();
    const [node, size] = vi.mocked(renderToPng).mock.calls[0]!;
    expect(size).toEqual({ width: 1080, height: 1920 });
    // The rhythm is redrawn (release 2's Task 4), and lies on the soft paper.
    expect(node).toHaveClass("recap-surface-soft", "h-[640px]");
    expect(node).not.toHaveClass("recap-night");
  });

  it("waits for the fonts of the stage's words, and then for each of its pictures, before it draws", async () => {
    const order: string[] = [];
    vi.mocked(loadShareFonts).mockImplementation(async () => {
      order.push("fonts");
      return true;
    });
    Object.defineProperty(HTMLImageElement.prototype, "decode", {
      configurable: true,
      value: vi.fn(async () => {
        order.push("decode");
      }),
    });
    vi.mocked(renderToPng).mockImplementation(async () => {
      order.push("render");
      return new Blob(["png"]);
    });
    await renderPanel();
    expect(order[0]).toBe("fonts");
    expect(order.at(-1)).toBe("render");
    expect(order.filter((step) => step === "decode").length).toBeGreaterThan(0);
    const [text] = vi.mocked(loadShareFonts).mock.calls[0]!;
    expect(text).toContain("最常在晚上 9 點開台");
    expect(text).toContain("timeline.oshi.tw");
  });

  it("draws anyway when a picture will not decode", async () => {
    Object.defineProperty(HTMLImageElement.prototype, "decode", {
      configurable: true,
      value: vi.fn(async () => {
        throw new DOMException("broken", "EncodingError");
      }),
    });
    await renderPanel();
    expect(renderToPng).toHaveBeenCalledTimes(1);
  });

  it("draws anyway when a picture is still not there after eight seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    Object.defineProperty(HTMLImageElement.prototype, "decode", { configurable: true, value: vi.fn(() => new Promise<void>(() => {})) });
    await renderPanel({ settle: false });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(7_900);
    });
    expect(renderToPng).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(renderToPng).toHaveBeenCalledTimes(1);
    await drawn(1);
  });

  it("draws once for each size while the panel is open, however often the size is chosen", async () => {
    const user = userEvent.setup();
    await renderPanel();
    await user.click(screen.getByRole("radio", { name: "貼文" }));
    await drawn(2);
    await user.click(screen.getByRole("radio", { name: "限時動態" }));
    await user.click(screen.getByRole("radio", { name: "貼文" }));
    await user.click(screen.getByRole("radio", { name: "限時動態" }));
    expect(renderToPng).toHaveBeenCalledTimes(2);
    expect(loadShareFonts).toHaveBeenCalledTimes(2);
  });

  it("is drawn once when the size changes before the first image is done", async () => {
    const user = userEvent.setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.mocked(renderToPng).mockImplementationOnce(async () => {
      await gate;
      return new Blob(["story"]);
    });
    await renderPanel({ settle: false });
    await user.click(screen.getByRole("radio", { name: "貼文" }));
    await user.click(screen.getByRole("radio", { name: "限時動態" }));
    release();
    await shareButton();
    await drawn(2);
    expect(renderToPng).toHaveBeenCalledTimes(2);
  });

  it("keeps the fonts of one image in the document while it is drawn, by drawing one image at a time", async () => {
    const user = userEvent.setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.mocked(renderToPng).mockImplementationOnce(async () => {
      await gate;
      return new Blob(["story"]);
    });
    await renderPanel({ settle: false });
    await waitFor(() => expect(renderToPng).toHaveBeenCalledTimes(1));
    await user.click(screen.getByRole("radio", { name: "貼文" }));
    // The story is still being drawn: the post's fonts are not fetched yet, or they would replace the story's.
    expect(loadShareFonts).toHaveBeenCalledTimes(1);
    release();
    await drawn(2);
    expect(renderToPng).toHaveBeenCalledTimes(2);
    expect(loadShareFonts).toHaveBeenCalledTimes(2);
  });

  it("is shown as a skeleton while it is drawn, with the buttons that need it held back, and as a picture after", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.mocked(renderToPng).mockImplementationOnce(async () => {
      await gate;
      return new Blob(["png"]);
    });
    await renderPanel({ settle: false });
    expect(screen.getByTestId("share-skeleton")).toBeInTheDocument();
    // The skeleton is a still shape: a placeholder that pulses is an animation that does not settle, and the recap has none (the review of the whole branch).
    expect(screen.getByTestId("share-skeleton").className).not.toMatch(/animate-/);
    expect(screen.queryByRole("img", { name: "作息的分享圖" })).toBeNull();
    expect(screen.getByRole("button", { name: "分享圖片" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "下載圖片", hidden: true })).toHaveAttribute("aria-disabled", "true");
    release();
    const preview = await screen.findByRole("img", { name: "作息的分享圖" });
    expect(preview).toHaveAttribute("src", "blob:share-1");
    expect(screen.queryByTestId("share-skeleton")).toBeNull();
    expect(screen.getByRole("button", { name: "分享圖片" })).toBeEnabled();
  });

  it("is previewed 200 px high, whole", async () => {
    await renderPanel();
    const preview = await screen.findByRole("img", { name: "作息的分享圖" });
    expect(preview.parentElement).toHaveClass("h-[200px]");
    expect(preview).toHaveClass("object-contain", "max-w-full");
  });

  it("says what card the preview is of", async () => {
    await renderPanel({ card: "summary" });
    expect(await screen.findByRole("img", { name: "收藏卡的分享圖" })).toBeInTheDocument();
  });

  it("says when it could not be drawn, and draws again when asked", async () => {
    const user = userEvent.setup();
    vi.mocked(renderToPng).mockRejectedValueOnce(new Error("no canvas"));
    await renderPanel({ settle: false });
    expect(await screen.findByRole("alert")).toHaveTextContent("圖片沒有產生出來");
    expect(screen.queryByTestId("share-skeleton")).toBeNull();
    expect(screen.getByRole("button", { name: "分享圖片" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "再試一次" }));
    await shareButton();
    expect(renderToPng).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("draws anyway when the fonts could not be loaded: the frame falls back to the system fonts", async () => {
    vi.mocked(loadShareFonts).mockResolvedValue(false);
    await renderPanel();
    expect(renderToPng).toHaveBeenCalledTimes(1);
  });

  it("is let go of when the panel closes: each address is revoked, and a late image is not kept", async () => {
    const user = userEvent.setup();
    const { unmount } = await renderPanel();
    await user.click(screen.getByRole("radio", { name: "貼文" }));
    await waitFor(() => expect(created).toHaveLength(2));
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
    for (const url of created) expect(URL.revokeObjectURL).toHaveBeenCalledWith(url);
  });

  it("makes no address for an image that is done after the panel is closed", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.mocked(renderToPng).mockImplementationOnce(async () => {
      await gate;
      return new Blob(["late"]);
    });
    const { unmount } = await renderPanel({ settle: false });
    await waitFor(() => expect(renderToPng).toHaveBeenCalledTimes(1));
    unmount();
    await act(async () => {
      release();
      await gate;
    });
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});

// The release check (Task 20): yt3.ggpht.com refused snapdom's own requests for the avatar now and then (429), and the image had a grey
// circle with 「img」 in it. The panel fetches the avatar itself as it opens (inlinePicture), and the stage draws what came, or the initial.
describe("the avatar of the image", () => {
  const sources = (root: HTMLElement = stage()) => [...root.querySelectorAll("img")].map((img) => img.getAttribute("src"));

  it("is fetched once as the panel opens, and drawn from what came, so that the engine never asks YouTube for it", async () => {
    await renderPanel();
    expect(inlinePicture).toHaveBeenCalledOnce();
    expect(inlinePicture).toHaveBeenCalledWith(AVATAR);
    expect(sources()).toContain(AVATAR_DATA);
    expect(sources()).not.toContain(AVATAR);
  });

  it.each(["cover", "summary"] as const)("is drawn from what came in the body of the %s card as well", async (card) => {
    await renderPanel({ card });
    expect(sources()).toContain(AVATAR_DATA);
    expect(sources()).not.toContain(AVATAR);
  });

  it("is drawn from what came in the summary's landscape image", async () => {
    const user = userEvent.setup();
    await renderPanel({ card: "summary" });
    await user.click(screen.getByRole("radio", { name: "橫式" }));
    await drawn(2);
    expect(sources(within(stage()).getByTestId("share-landscape"))).toEqual([AVATAR_DATA]);
  });

  it.each(["rhythm", "cover", "summary"] as const)("is the channel's initial in the %s card when YouTube would not give it", async (card) => {
    vi.mocked(inlinePicture).mockResolvedValue(null);
    await renderPanel({ card });
    expect(sources()).not.toContain(AVATAR);
    expect(within(stage()).getAllByText("汐").length).toBeGreaterThan(0);
  });

  it("is waited for before anything is drawn", async () => {
    let give: (data: string | null) => void = () => {};
    vi.mocked(inlinePicture).mockImplementation(() => new Promise((resolve) => {
      give = resolve;
    }));
    await renderPanel({ settle: false });
    await act(async () => {});
    expect(stage().childElementCount).toBe(0);
    expect(loadShareFonts).not.toHaveBeenCalled();
    expect(renderToPng).not.toHaveBeenCalled();
    await act(async () => give(AVATAR_DATA));
    await shareButton();
    expect(renderToPng).toHaveBeenCalledTimes(1);
    expect(sources()).toContain(AVATAR_DATA);
  });
});

describe("「分享圖片」", () => {
  it("shares the image as a file with the text, which holds the address: never as a url of its own", async () => {
    const user = userEvent.setup();
    const share = stubShare(async () => {});
    await renderPanel();
    await user.click(await shareButton());
    expect(share).toHaveBeenCalledTimes(1);
    const [data] = share.mock.calls[0]!;
    expect(data).toEqual({ files: [expect.objectContaining({ name: "mina-2026-rhythm-story.png", type: "image/png" })], text: TEXT });
    expect(data).not.toHaveProperty("url");
    expect(navigator.canShare).toHaveBeenCalledWith(expect.objectContaining({ files: [expect.any(File)] }));
  });

  it("is the text of the card as shareText writes it", async () => {
    const user = userEvent.setup();
    const share = stubShare(async () => {});
    const { view } = await renderPanel();
    await user.click(await shareButton());
    expect(share.mock.calls[0]![0].text).toBe(shareText(ctx, view, "https://timeline.oshi.tw/recap/2026/mina#rhythm"));
  });

  it("calls share before anything is awaited: the click's own turn is the one iOS lets a share happen in", async () => {
    const share = stubShare(async () => {});
    await renderPanel();
    const button = await shareButton();
    // fireEvent runs the handler to its end before it returns, and nothing else runs in between.
    fireEvent.click(button);
    expect(share).toHaveBeenCalledTimes(1);
  });

  it("names a month's file and writes a month's address", async () => {
    const user = userEvent.setup();
    const share = stubShare(async () => {});
    await renderPanel({ card: "calendar", context: recapContext(monthDocument()) });
    await user.click(await shareButton());
    const [data] = share.mock.calls[0]!;
    expect(data.files[0].name).toBe("mina-2026-11-calendar-story.png");
    expect(data.text).toContain("https://timeline.oshi.tw/recap/2026/mina?month=11#calendar");
  });

  it("shares the size that is chosen, and names it", async () => {
    const user = userEvent.setup();
    const share = stubShare(async () => {});
    await renderPanel({ card: "summary" });
    await user.click(screen.getByRole("radio", { name: "橫式" }));
    await user.click(await shareButton());
    expect(share.mock.calls[0]![0].files[0].name).toBe("mina-2026-summary-landscape.png");
  });

  it("downloads the file when the browser cannot share files", async () => {
    const user = userEvent.setup();
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });
    await renderPanel();
    await user.click(await shareButton());
    expect(clicked).toHaveLength(1);
    expect(clicked[0]).toHaveAttribute("download", "mina-2026-rhythm-story.png");
    expect(clicked[0]).toHaveAttribute("href", "blob:share-1");
  });

  it("downloads it when canShare says the files cannot be shared", async () => {
    const user = userEvent.setup();
    const share = stubShare(async () => {}, () => false);
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });
    await renderPanel();
    await user.click(await shareButton());
    expect(share).not.toHaveBeenCalled();
    expect(clicked).toHaveLength(1);
  });

  // Review Focus 5.
  it("is silent when the reader closes the share sheet", async () => {
    const user = userEvent.setup();
    stubShare(async () => {
      throw new DOMException("Share canceled", "AbortError");
    });
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });
    await renderPanel();
    await user.click(await shareButton());
    await act(async () => {});
    expect(screen.queryByRole("alert")).toBeNull();
    expect(clicked).toHaveLength(0);
  });

  it("downloads the file instead when the share fails for another reason", async () => {
    const user = userEvent.setup();
    stubShare(async () => {
      throw new DOMException("not allowed", "NotAllowedError");
    });
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });
    await renderPanel();
    await user.click(await shareButton());
    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("the other ways out", () => {
  it("download the image: 「下載圖片」 is a link to it, named for the file", async () => {
    await renderPanel();
    const link = screen.getByRole("link", { name: "下載圖片" });
    expect(link).toHaveAttribute("href", "blob:share-1");
    expect(link).toHaveAttribute("download", "mina-2026-rhythm-story.png");
  });

  it("follow the size: the link has the post's name and address once the post is drawn", async () => {
    const user = userEvent.setup();
    await renderPanel();
    await user.click(screen.getByRole("radio", { name: "貼文" }));
    await waitFor(() => expect(screen.getByRole("link", { name: "下載圖片" })).toHaveAttribute("download", "mina-2026-rhythm-post.png"));
    expect(screen.getByRole("link", { name: "下載圖片" })).toHaveAttribute("href", "blob:share-2");
  });

  it("copy the link to the card, which the page resolves against its own address", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    await renderPanel();
    await user.click(screen.getByRole("button", { name: "複製連結" }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/recap/2026/mina#rhythm`);
    expect(await screen.findByText("已複製分享連結")).toBeInTheDocument();
  });

  it("copy a month's link with its month", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    await renderPanel({ card: "calendar", context: recapContext(monthDocument()) });
    await user.click(screen.getByRole("button", { name: "複製連結" }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/recap/2026/mina?month=11#calendar`);
    await screen.findByText("已複製分享連結");
  });

  it("say so inside the dialog, so that the toast and its fallback are inside the focus trap", async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn(async () => {}) } });
    await renderPanel();
    await user.click(screen.getByRole("button", { name: "複製連結" }));
    expect(screen.getByRole("dialog")).toContainElement(await screen.findByText("已複製分享連結"));
  });

  it("show the address to copy by hand when the clipboard will not take it, which Tab can reach", async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn(async () => { throw new DOMException("denied", "NotAllowedError"); }) },
    });
    await renderPanel();
    await user.click(screen.getByRole("button", { name: "複製連結" }));
    const input = await screen.findByRole("textbox", { name: "分享連結" });
    expect(screen.getByRole("dialog")).toContainElement(input);
    expect(input).toHaveValue(`${window.location.origin}/recap/2026/mina#rhythm`);
    const dismiss = screen.getByRole("button", { name: "關閉分享連結" });
    // The review of Task 15: the night's stylesheet finds this button by its attribute, to keep the one ring of the night on it.
    expect(dismiss).toHaveAttribute("data-share-dismiss");
    expect(screen.getByRole("dialog")).toContainElement(dismiss);
    dismiss.focus();
    await user.tab();
    expect(screen.getByRole("button", { name: "關閉" })).toHaveFocus();
  });

  // The hook draws the timeline's feedback unless it is told how to draw another, and the recap, which stays as it was when the timeline was redrawn (site redesign §17), tells it:
  // what the panel says for itself is the night's own, with the classes that it has always had, and none of the timeline's.
  it("say so in the night's own look, and not in the timeline's", async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn(async () => {}) } });
    await renderPanel();
    await user.click(screen.getByRole("button", { name: "複製連結" }));
    const message = await screen.findByText("已複製分享連結");
    expectNightFeedback("message", message);
    expect(message.closest(".tl-page")).toBeNull();
  });

  it("show the address to copy by hand in the night's own look too, with the field and the button that the panel has always had", async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn(async () => { throw new DOMException("denied", "NotAllowedError"); }) },
    });
    await renderPanel();
    await user.click(screen.getByRole("button", { name: "複製連結" }));
    const field = await screen.findByRole("textbox", { name: "分享連結" });
    const panel = field.parentElement!;
    expect(panel.closest(".tl-page")).toBeNull();
    expectNightFeedback("message", screen.getByText("請手動複製分享連結"));
    expectNightFeedback("panel", panel);
    expectNightFeedback("field", field);
    expectNightFeedback("dismiss", within(panel).getByRole("button", { name: "關閉分享連結" }));
  });

  it("post to X, Threads and LINE in a new tab, with the card's text", async () => {
    await renderPanel();
    const links = {
      "發到 X": `https://x.com/intent/post?text=${encodeURIComponent(TEXT)}`,
      Threads: `https://www.threads.com/intent/post?text=${encodeURIComponent(TEXT)}`,
      LINE: `https://line.me/R/share?text=${encodeURIComponent(TEXT)}`,
    };
    for (const [name, href] of Object.entries(links)) {
      const link = screen.getByRole("link", { name });
      expect(link).toHaveAttribute("href", href);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
  });

  it("need no image: they are there before it is drawn", async () => {
    neverDrawn();
    await renderPanel({ settle: false });
    expect(screen.getByRole("link", { name: "發到 X" })).toHaveAttribute("href", expect.stringContaining("https://x.com/intent/post?text="));
  });
});

describe("the sheet's motion", () => {
  it("fades and slides in over 150 ms", async () => {
    expect(declarationsOf(".share-sheet")).toMatch(/animation:\s*share-sheet-in 150ms/);
    expect(GLOBALS_CSS).toMatch(/@keyframes share-sheet-in\s*\{[^}]*opacity:\s*0/);
  });

  it("does neither when the reader asked for less motion", async () => {
    expect(GLOBALS_CSS).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^@]*\.share-sheet\s*\{[^}]*animation:\s*none/);
  });
});
