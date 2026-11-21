import { Box, Text } from "ink";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { keyVariants } from "../borderLabels";
import {
  defaultCellSize,
  fitImage,
  halfBlockRows,
  type CellBox,
  type CellSize,
  type Picture,
} from "../halfBlocks";
import { theme } from "../theme";
import { TitledBox } from "../TitledBox";
import type { Rect } from "./hitTest";
import {
  fitInArea,
  iterm2Image,
  kittyPlace,
  type FramePainter,
} from "./framePainter";
import type { GraphicsProtocol, TerminalGraphics } from "./graphics";
import { borderSize } from "./paneLayout";
import { encodePng } from "./pictureEncoding";
import type { ImageViewerPopup } from "./useImageViewer";

/** Cells left clear around the viewer on every side. */
const viewerMargin = 2;

/** Where the viewer is drawn: the whole screen but a margin all round (all of it when it is too small for that). */
export function imageViewerFrame(columns: number, rows: number): Rect {
  const margin = (size: number) => (size > 2 * viewerMargin + 2 ? viewerMargin : 0);

  return {
    top: margin(rows),
    left: margin(columns),
    width: columns - 2 * margin(columns),
    height: rows - 2 * margin(rows),
  };
}

/** The cells inside the viewer's border, which the picture is fitted to. */
export function imageViewerInner(columns: number, rows: number): CellBox {
  const { width, height } = imageViewerFrame(columns, rows);

  return {
    cols: Math.max(1, width - 2 * borderSize),
    rows: Math.max(1, height - 2 * borderSize),
  };
}

const lowResolutionNote = "low-resolution preview";

/**
 * What the keys do while the viewer is open, for its bottom border: the
 * position and the arrows only with several images, and (when
 * `lowResolution`) the note that the picture is made of half-blocks. Longest
 * first; the note goes before any key.
 */
export function imageViewerKeyHints(
  count: number,
  position: number,
  lowResolution = true,
): string[] {
  const forms = keyVariants(
    [
      ...(count > 1 ? [`${position}/${count}`, "←/→"] : []),
      "o browser",
      "Esc close",
    ].join(" · "),
  );

  return lowResolution
    ? [`${forms[0]} · ${lowResolutionNote}`, ...forms]
    : forms;
}

/**
 * The image viewer over the panes: a titled box with the image's name on its
 * top border, its keys on the bottom one, and inside it the picture, centred
 * and kept in proportion for the cells `graphics` says the terminal has: in
 * half-blocks, or drawn by the terminal itself (see `PaintedPicture`) when
 * `graphics` has a protocol and a painter; "Loading…" until the picture is
 * ready, or why there is none.
 */
export function ImageViewer({
  viewer,
  columns,
  height,
  graphics,
}: {
  viewer: ImageViewerPopup;
  columns: number;
  height: number;
  graphics?: TerminalGraphics;
}) {
  const cell = graphics?.cellSize ?? defaultCellSize;
  const protocol = graphics?.painter ? graphics.protocol : undefined;
  const { top, left, width, height: boxHeight } = imageViewerFrame(columns, height);
  const inner = imageViewerInner(columns, height);
  const { image, picture, failed } = viewer;
  const drawn = useMemo(
    () =>
      picture && !protocol
        ? halfBlockRows(
            picture,
            fitImage(inner, picture.width, picture.height, cell),
            theme.popupBackground,
          )
        : [],
    [picture, protocol, inner.cols, inner.rows, cell.width, cell.height],
  );

  return (
    <TitledBox
      frame={{ position: "absolute", top, left }}
      width={width}
      height={boxHeight}
      borderColor={theme.popupBorder}
      background={theme.popupBackground}
      labels={{
        topLeft: {
          text: image?.name ?? "",
          color: theme.popupTitle,
          bold: true,
        },
        bottomLeft: {
          text: imageViewerKeyHints(
            viewer.count,
            viewer.position,
            !protocol && graphics?.probing !== true,
          ),
          color: theme.secondaryText,
          keyColor: theme.keyHintText,
        },
      }}
    >
      <Box
        width={inner.cols}
        height={inner.rows}
        flexShrink={0}
        overflow="hidden"
        alignItems="center"
        justifyContent="center"
        flexDirection="column"
      >
        {failed ? (
          <>
            <Text color={theme.error}>Couldn't load this image.</Text>
            <Text color={theme.secondaryText}>
              Press o to open it in the browser.
            </Text>
          </>
        ) : picture && protocol && graphics?.painter ? (
          <PaintedPicture
            picture={picture}
            protocol={protocol}
            painter={graphics.painter}
            area={{
              col: left + borderSize,
              row: top + borderSize,
              cols: inner.cols,
              rows: inner.rows,
            }}
            cell={graphics.cellSize}
          />
        ) : picture ? (
          <Box flexDirection="column" flexShrink={0}>
            {drawn.map((runs, row) => (
              <Text key={row}>
                {runs.map((run, at) => (
                  <Text
                    key={at}
                    color={run.color}
                    backgroundColor={run.backgroundColor}
                  >
                    {run.text}
                  </Text>
                ))}
              </Text>
            ))}
          </Box>
        ) : (
          <Text color={theme.secondaryText}>Loading…</Text>
        )}
      </Box>
    </TitledBox>
  );
}

/** What a cell measures in pixels when the terminal didn't say, for sizing the picture sent to an iTerm2 terminal. */
const assumedPixelCell: CellSize = { width: 10, height: 20 };

type Encoded = { picture: Picture; key: string; png: Buffer };

/**
 * Leaves the picture's place empty and has the terminal draw it there, by
 * `protocol`. The PNG is made once, then kept: for kitty the whole picture
 * (sent once, then placed by cells, and deleted when it goes), for iTerm2 the
 * picture scaled to the box it fills in pixels, which is sent again in every
 * frame and so must be small. What to draw is registered from layout
 * effects, whose cleanups run before Ink writes the frame that closes or
 * swaps the viewer; a passive effect would clean up after that frame had
 * drawn the old picture again.
 */
function PaintedPicture({
  picture,
  protocol,
  painter,
  area,
  cell,
}: {
  picture: Picture;
  protocol: GraphicsProtocol;
  painter: FramePainter;
  area: CellBox & { col: number; row: number };
  cell: CellSize | undefined;
}) {
  const shape = cell ?? defaultCellSize;
  const pixels = cell ?? assumedPixelCell;
  const fitted = fitInArea(area, picture.width, picture.height, shape);
  const boxPixels = {
    width: fitted.cols * pixels.width,
    height: fitted.rows * pixels.height,
  };
  const key =
    protocol === "kitty" ? "kitty" : `iterm2:${boxPixels.width}x${boxPixels.height}`;
  const [encoded, setEncoded] = useState<Encoded>();
  const ready =
    encoded?.picture === picture && encoded.key === key ? encoded : undefined;
  const kittyId = useRef<number>(0);

  useEffect(() => {
    let current = true;

    encodePng(picture, protocol === "iterm2" ? boxPixels : undefined)
      .then((png) => current && setEncoded({ picture, key, png }))
      .catch(() => {
        // The picture was already decoded, so this shouldn't happen; if it
        // does, nothing is drawn rather than the rejection going unhandled.
      });

    return () => {
      current = false;
    };
  }, [picture, key]);

  useLayoutEffect(() => {
    if (protocol !== "kitty" || !ready) {
      return;
    }

    const id = painter.sendKitty(ready.png);

    kittyId.current = id;

    return () => painter.deleteKitty(id);
  }, [ready, protocol, painter]);

  useLayoutEffect(() => {
    if (!ready) {
      return;
    }

    if (protocol === "kitty") {
      const id = kittyId.current;

      painter.draw(() => kittyPlace(id, fitted));
    } else {
      const sequence = iterm2Image(ready.png, fitted);

      painter.draw(() => sequence);
    }

    return () => painter.draw(undefined);
  }, [ready, protocol, painter, fitted.col, fitted.row, fitted.cols, fitted.rows]);

  return <Box width={area.cols} height={area.rows} />;
}
