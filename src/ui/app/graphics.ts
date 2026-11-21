import type { CellSize } from "../halfBlocks";
import type { FramePainter } from "./framePainter";
import type { ProbeResult } from "./terminalAnswers";

/** How a terminal can be made to draw a picture other than as half-blocks. */
export type GraphicsProtocol = "kitty" | "iterm2";

/**
 * What the terminal can do with pictures, as far as the app is told. Without
 * it (App-level tests, runs without a TTY) the viewer draws half-blocks for
 * cells of 1:2.
 */
export type TerminalGraphics = {
  /** The size of a cell in pixels, when known; the picture is shaped to it. */
  cellSize?: CellSize;
  /** What to draw the picture with; half-blocks when none. */
  protocol?: GraphicsProtocol;
  /** True while the startup probe hasn't finished: the viewer waits, since it doesn't yet know the cell size or the protocol. */
  probing?: boolean;
  /** Where kitty and iTerm2 pictures are registered to be drawn in every frame. Without one the viewer draws half-blocks. */
  painter?: FramePainter;
};

const iterm2Name = /iterm/i;

/**
 * What the probe's answers say the terminal can draw: kitty graphics when it
 * answered the kitty query OK, else iTerm2's inline images when it answered
 * `ReportCellSize` or says it is iTerm2 (the XTVERSION name, else
 * `TERM_PROGRAM`), else none.
 */
export function chooseProtocol(
  probe: ProbeResult,
  termProgram: string | undefined,
): GraphicsProtocol | undefined {
  if (probe.kitty === true) {
    return "kitty";
  }

  const iterm2 =
    probe.iterm2Cell !== undefined ||
    (probe.name !== undefined
      ? iterm2Name.test(probe.name)
      : termProgram === "iTerm.app");

  return iterm2 ? "iterm2" : undefined;
}

/**
 * The cell size in pixels: `configured` (the config's `imageCellSize`) when
 * set, else iTerm2's report times its scale, else the answer to `CSI 16 t`,
 * else the window's pixels over its `columns` and `rows`, else unknown.
 */
export function chooseCellSize(
  probe: ProbeResult,
  terminal: { columns?: number; rows?: number },
  configured?: CellSize,
): CellSize | undefined {
  if (configured) {
    return configured;
  }

  const { iterm2Cell, cell, window } = probe;

  if (iterm2Cell) {
    return {
      width: iterm2Cell.width * iterm2Cell.scale,
      height: iterm2Cell.height * iterm2Cell.scale,
    };
  }

  if (cell && cell.width > 0 && cell.height > 0) {
    return cell;
  }

  if (window && terminal.columns && terminal.rows) {
    return {
      width: window.width / terminal.columns,
      height: window.height / terminal.rows,
    };
  }

  return undefined;
}
