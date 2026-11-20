import type { CellSize } from "../halfBlocks";

/**
 * What the terminal can do with pictures, as far as the app is told. Without
 * it (App-level tests, runs without a TTY) the viewer draws half-blocks for
 * cells of 1:2.
 */
export type TerminalGraphics = {
  /** The size of a cell in pixels, when known; the picture is shaped to it. */
  cellSize?: CellSize;
};
