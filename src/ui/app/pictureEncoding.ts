import type { Picture } from "../halfBlocks";

/** The longest side, in pixels, a picture is sent to the terminal at. */
export const maxSentPixels = 2048;

/**
 * The picture as a PNG, which is what kitty and iTerm2 take whatever the
 * download was (JPEG, GIF…). It is scaled down to fit `within` pixels (and
 * `maxSentPixels`) when it is bigger, never up, so what is sent stays small.
 */
export async function encodePng(
  { image, width, height }: Picture,
  within?: { width: number; height: number },
): Promise<Buffer> {
  const scale = Math.min(
    1,
    maxSentPixels / Math.max(width, height),
    within ? within.width / width : 1,
    within ? within.height / height : 1,
  );

  if (scale >= 1) {
    return image.getBuffer("image/png");
  }

  return image
    .clone()
    .resize({
      w: Math.max(1, Math.round(width * scale)),
      h: Math.max(1, Math.round(height * scale)),
    })
    .getBuffer("image/png");
}
