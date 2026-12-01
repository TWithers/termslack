import type { PixelSize } from "../../pixelSize";
import type { CellBox } from "../halfBlocks";

const endSynchronizedUpdate = "\x1b[?2026l";
const saveCursor = "\x1b7";
const restoreCursor = "\x1b8";
const moveTo = (row: number, col: number) => `\x1b[${row + 1};${col + 1}H`;

/** A place on the screen, in cells counted from the top left corner (0, 0). */
export type CellArea = CellBox & { col: number; row: number };

/**
 * Draws kitty and iTerm2 images in step with Ink's frames. Ink rewrites
 * every line of a changed frame, which erases an image, so the image is
 * written again in the same synchronized update, just before its end; an
 * image written after the frame flickers. What to draw is registered with
 * `draw` (from a layout effect, so the frame that closes or swaps the viewer
 * is written without it).
 */
export type FramePainter = {
  /** The terminal's output as Ink should be given it: the same stream, but the image is written before each frame's synchronized update ends, wherever in a write that marker is. */
  stdout: NodeJS.WriteStream;
  /** What to write into every frame from now on, and once straight away since an unchanged frame isn't rewritten; undefined stops drawing. */
  draw(image: (() => string) | undefined): void;
  /** Sends a PNG to a kitty terminal under a new id, without showing it, and returns the id. */
  sendKitty(png: Buffer): number;
  /** Removes a kitty image sent by `sendKitty`, with its data. */
  deleteKitty(id: number): void;
  /** Removes every kitty image still sent (when quitting). */
  deleteAllKitty(): void;
};

export function createFramePainter(output: NodeJS.WriteStream): FramePainter {
  let image: (() => string) | undefined;
  let lastId = 0;
  const sent = new Set<number>();

  const write = (chunk: unknown, ...rest: unknown[]) => {
    const end =
      typeof chunk === "string" ? chunk.lastIndexOf(endSynchronizedUpdate) : -1;
    const written =
      image && typeof chunk === "string" && end >= 0
        ? chunk.slice(0, end) + image() + chunk.slice(end)
        : chunk;

    return (output.write as (...args: unknown[]) => boolean)(written, ...rest);
  };

  return {
    stdout: new Proxy(output, {
      get(target, property) {
        if (property === "write") {
          return write;
        }

        const value = Reflect.get(target, property, target);

        return typeof value === "function" ? value.bind(target) : value;
      },
    }),
    draw(next) {
      image = next;

      if (next) {
        output.write(next());
      }
    },
    sendKitty(png) {
      const id = ++lastId;

      sent.add(id);
      output.write(kittyTransmit(id, png));

      return id;
    },
    deleteKitty(id) {
      if (sent.delete(id)) {
        output.write(kittyDelete(id));
      }
    },
    deleteAllKitty() {
      for (const id of sent) {
        output.write(kittyDelete(id));
      }

      sent.clear();
    },
  };
}

/**
 * The cells an image of `width` by `height` pixels takes inside `area` when
 * scaled to fit, kept in proportion for cells of `cell` pixels, and centred.
 */
export function fitInArea(
  area: CellArea,
  width: number,
  height: number,
  cell: PixelSize,
): CellArea {
  const scale = Math.min(
    (area.cols * cell.width) / width,
    (area.rows * cell.height) / height,
  );
  const cols = Math.max(
    1,
    Math.min(area.cols, Math.round((width * scale) / cell.width)),
  );
  const rows = Math.max(
    1,
    Math.min(area.rows, Math.round((height * scale) / cell.height)),
  );

  return {
    col: area.col + Math.floor((area.cols - cols) / 2),
    row: area.row + Math.floor((area.rows - rows) / 2),
    cols,
    rows,
  };
}

const chunkSize = 4096;

/** The escape sequences that send a PNG to kitty under `id` without showing it, in 4096-byte pieces of base64. */
export function kittyTransmit(id: number, png: Buffer): string {
  const data = png.toString("base64");
  const pieces: string[] = [];

  for (let start = 0; start < data.length; start += chunkSize) {
    const more = start + chunkSize < data.length ? 1 : 0;
    const piece = data.slice(start, start + chunkSize);

    pieces.push(
      start === 0
        ? `\x1b_Ga=t,f=100,i=${id},q=2,m=${more};${piece}\x1b\\`
        : `\x1b_Gm=${more},q=2;${piece}\x1b\\`,
    );
  }

  return pieces.join("");
}

/** Shows kitty image `id` scaled to `area`, as placement 1 so a new one replaces the old; the cursor is left where it was. */
export function kittyPlace(id: number, area: CellArea): string {
  return `${saveCursor}${moveTo(area.row, area.col)}\x1b_Ga=p,i=${id},p=1,c=${area.cols},r=${area.rows},C=1,q=2\x1b\\${restoreCursor}`;
}

/** Removes kitty image `id`, its placements and its data. */
export function kittyDelete(id: number): string {
  return `\x1b_Ga=d,d=I,i=${id},q=2\x1b\\`;
}

/** An iTerm2 inline image of `png` drawn into `area`; the cursor is left where it was. */
export function iterm2Image(png: Buffer, area: CellArea): string {
  return `${saveCursor}${moveTo(area.row, area.col)}\x1b]1337;File=inline=1;size=${png.length};width=${area.cols};height=${area.rows};preserveAspectRatio=1;doNotMoveCursor=1:${png.toString("base64")}\x07${restoreCursor}`;
}
