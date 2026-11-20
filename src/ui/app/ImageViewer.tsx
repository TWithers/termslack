import { Box, Text } from "ink";
import { useMemo } from "react";
import { keyVariants } from "../borderLabels";
import {
  defaultCellSize,
  fitImage,
  halfBlockRows,
  type CellBox,
  type CellSize,
} from "../halfBlocks";
import { theme } from "../theme";
import { TitledBox } from "../TitledBox";
import type { Rect } from "./hitTest";
import { borderSize } from "./paneLayout";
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
 * position and the arrows only with several images, and the note that the
 * picture is made of half-blocks. Longest first; the note goes before any key.
 */
export function imageViewerKeyHints(
  count: number,
  position: number,
): string[] {
  const forms = keyVariants(
    [
      ...(count > 1 ? [`${position}/${count}`, "←/→"] : []),
      "o browser",
      "Esc close",
    ].join(" · "),
  );

  return [`${forms[0]} · ${lowResolutionNote}`, ...forms];
}

/**
 * The image viewer over the panes: a titled box with the image's name on its
 * top border, its keys on the bottom one, and inside it the picture in
 * half-blocks, centred and kept in proportion for cells of the shape `cell`;
 * "Loading…" until the picture is ready, or why there is none.
 */
export function ImageViewer({
  viewer,
  columns,
  height,
  cell = defaultCellSize,
}: {
  viewer: ImageViewerPopup;
  columns: number;
  height: number;
  cell?: CellSize;
}) {
  const { top, left, width, height: boxHeight } = imageViewerFrame(columns, height);
  const inner = imageViewerInner(columns, height);
  const { image, picture, failed } = viewer;
  const drawn = useMemo(
    () =>
      picture
        ? halfBlockRows(
            picture,
            fitImage(inner, picture.width, picture.height, cell),
            theme.popupBackground,
          )
        : [],
    [picture, inner.cols, inner.rows, cell.width, cell.height],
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
          text: imageViewerKeyHints(viewer.count, viewer.position),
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
