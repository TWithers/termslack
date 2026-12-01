import { Jimp } from "jimp";
import type { PixelSize } from "../pixelSize";

/** A decoded image, ready to be scaled and drawn. */
export type DecodedImage = {
  width: number;
  height: number;
  image: Awaited<ReturnType<typeof Jimp.read>>;
};

/** What a terminal cell measures in pixels; only the proportion matters. Cells are taken as 1:2 when the terminal doesn't say. */
export const defaultCellSize: PixelSize = { width: 1, height: 2 };

/** Decodes an image (PNG, JPEG, GIF, BMP or TIFF). Rejects bytes that aren't one. */
export async function decodeImage(bytes: Uint8Array): Promise<DecodedImage> {
  const image = await Jimp.read(Buffer.from(bytes));

  return { width: image.width, height: image.height, image };
}

/** A size in terminal cells. */
export type CellBox = { cols: number; rows: number };

/**
 * The cells an image of `width` by `height` pixels takes when it is scaled
 * to fit `box`, kept in proportion for cells of the shape `cell`.
 */
export function fitImage(
  box: CellBox,
  width: number,
  height: number,
  cell: PixelSize = defaultCellSize,
): CellBox {
  const scale = Math.min(
    (box.cols * cell.width) / width,
    (box.rows * cell.height) / height,
  );
  const cols = Math.round((width * scale) / cell.width);
  const rows = Math.round((height * scale) / cell.height);

  return {
    cols: Math.max(1, Math.min(box.cols, cols)),
    rows: Math.max(1, Math.min(box.rows, rows)),
  };
}

/** A stretch of neighbouring cells drawn alike: `▀` with the upper pixel as the text colour and the lower as the background. */
export type HalfBlockRun = {
  text: string;
  color: string;
  backgroundColor: string;
};

const hex = (value: number) => value.toString(16).padStart(2, "0");

/**
 * The image scaled to `cols` by `rows` cells and drawn as rows of runs:
 * every cell is a `▀` showing two pixels, so the image is `cols` by twice
 * `rows` pixels. Pixels that are mostly transparent show `background`.
 * Neighbouring cells of one colour pair share a run.
 */
export function halfBlockRows(
  decoded: DecodedImage,
  { cols, rows }: CellBox,
  background: string,
): HalfBlockRun[][] {
  const { data } = decoded.image
    .clone()
    .resize({ w: cols, h: rows * 2 }).bitmap;
  const pixel = (x: number, y: number) => {
    const at = (y * cols + x) * 4;

    return data[at + 3]! < 128
      ? background
      : `#${hex(data[at]!)}${hex(data[at + 1]!)}${hex(data[at + 2]!)}`;
  };

  return Array.from({ length: rows }, (_, row) => {
    const runs: HalfBlockRun[] = [];

    for (let x = 0; x < cols; x++) {
      const color = pixel(x, row * 2);
      const backgroundColor = pixel(x, row * 2 + 1);
      const last = runs.at(-1);

      if (last?.color === color && last.backgroundColor === backgroundColor) {
        last.text += "▀";
      } else {
        runs.push({ text: "▀", color, backgroundColor });
      }
    }

    return runs;
  });
}
