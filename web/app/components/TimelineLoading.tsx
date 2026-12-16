/**
 * What the page shows while it waits for the address to be read: a note of the page (site redesign §7.9), in the same panel and the same quiet colour as the other states.
 * The page that is exported for a VTuber is this and the top bar, which has no heading, so with their `name` it is also the page's h1, read and not seen: the name card, whose
 * h1 it is, comes with the data and takes the place of this one. The home page has no `name`, and the wordmark of its top bar is its heading.
 */
export default function TimelineLoading({ name }: { name?: string }) {
  return (
    <>
      {name && <h1 className="sr-only">{name}</h1>}
      <div role="status" className="tl-panel tl-block mx-auto mt-6 max-w-2xl p-6 text-center text-[14px] text-balance text-[var(--tl-muted)]">
        {name ? `正在載入 ${name} 的直播時間軸…` : "載入中…"}
      </div>
    </>
  );
}
