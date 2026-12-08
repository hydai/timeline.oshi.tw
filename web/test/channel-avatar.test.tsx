import { describe, expect, it } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import ChannelAvatar from "@/app/components/ChannelAvatar";

// The avatar of a channel is shared by the whole site, so every place that shows one keeps loading it late. The recap draws its share
// images on a stage outside the screen, where a picture that waits to come near the screen is never asked for: those callers say so.
describe("ChannelAvatar", () => {
  it("loads its picture late by default, as every caller of the site has always had it", () => {
    const { container } = render(<ChannelAvatar src="https://yt3.ggpht.com/mina-fictional=s88" name="汐月ミナ" size={40} />);
    expect(container.querySelector("img")).toHaveAttribute("loading", "lazy");
  });

  it("loads its picture at once when the caller says it is not lazy", () => {
    const { container } = render(<ChannelAvatar src="https://yt3.ggpht.com/mina-fictional=s88" name="汐月ミナ" size={40} lazy={false} />);
    const picture = container.querySelector("img")!;
    expect(picture).not.toHaveAttribute("loading", "lazy");
    expect(picture).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s88");
  });

  it("keeps the size, the hidden role and the picture of a lazy one as they were", () => {
    const { container } = render(<ChannelAvatar src="https://yt3.ggpht.com/mina-fictional=s88" name="汐月ミナ" size={40} lazy />);
    const avatar = container.firstElementChild!;
    expect(avatar).toHaveAttribute("aria-hidden", "true");
    expect(avatar).toHaveStyle({ width: "40px", height: "40px" });
    expect(container.querySelector("img")).toHaveAttribute("loading", "lazy");
  });

  it("falls back to the initial on the gradient, when there is no picture and when the picture fails, whatever `lazy` says", () => {
    const none = render(<ChannelAvatar src={null} name="ミナ" size={40} lazy={false} />);
    expect(none.container.querySelector("img")).toBeNull();
    expect(none.container).toHaveTextContent("ミ");
    none.unmount();
    const failing = render(<ChannelAvatar src="https://yt3.ggpht.com/gone-fictional=s88" name="mina" size={40} lazy={false} />);
    fireEvent.error(failing.container.querySelector("img")!);
    expect(failing.container.querySelector("img")).toBeNull();
    expect(failing.container).toHaveTextContent("M");
  });
});
