import { Jimp } from "jimp";

export type Rgba = [red: number, green: number, blue: number, alpha?: number];

const channel = (value: number) => value.toString(16).padStart(2, "0");

/** A PNG `width` by `height` pixels, each pixel the colour `pixel` gives for its column and row. */
export async function png(
  width: number,
  height: number,
  pixel: (x: number, y: number) => Rgba,
): Promise<Uint8Array> {
  const image = new Jimp({ width, height });

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [red, green, blue, alpha = 255] = pixel(x, y);

      image.setPixelColor(
        Number.parseInt(
          `${channel(red)}${channel(green)}${channel(blue)}${channel(alpha)}`,
          16,
        ),
        x,
        y,
      );
    }
  }

  return new Uint8Array(await image.getBuffer("image/png"));
}

/** A PNG of one colour. */
export const solidPng = (width: number, height: number, colour: Rgba) =>
  png(width, height, () => colour);

/** The truecolor escape that sets the text colour to `colour`, as chalk writes it. */
export const foreground = ([red, green, blue]: Rgba) =>
  `\u001b[38;2;${red};${green};${blue}m`;

/** The truecolor escape that sets the background to `colour`, as chalk writes it. */
export const background = ([red, green, blue]: Rgba) =>
  `\u001b[48;2;${red};${green};${blue}m`;
