// Generated images for the colour tests: the repo is public, so no real avatar belongs in it. Each image is the raw pixels
// the avatar sampler reads: 80 x 80, three bytes (R, G, B) a pixel, row by row. The size is written out here, not imported,
// so that a test fails when the sampler's size changes.
const SIZE = 80;

/** "#6A58E0" → [106, 88, 224]. */
export function hex(colour: string): [number, number, number] {
  if (!/^#[0-9A-F]{6}$/i.test(colour)) throw new Error(`not a #RRGGBB colour: ${colour}`);
  const value = Number.parseInt(colour.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** An image whose pixel at column `x` and row `y` has the colour `colourAt` gives. */
export function image(colourAt: (x: number, y: number) => [number, number, number]): Uint8Array {
  const rgb = new Uint8Array(SIZE * SIZE * 3);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) rgb.set(colourAt(x, y), (y * SIZE + x) * 3);
  }
  return rgb;
}

/** One colour all over. */
export function solid(colour: string): Uint8Array {
  const pixel = hex(colour);
  return image(() => pixel);
}

/** A disc of one colour, centred in the image with a radius of 30 px, on a ground of another. */
export function disc(inside: string, outside: string): Uint8Array {
  const [within, around] = [hex(inside), hex(outside)];
  return image((x, y) => (Math.hypot(x + 0.5 - 40, y + 0.5 - 40) <= 30 ? within : around));
}
