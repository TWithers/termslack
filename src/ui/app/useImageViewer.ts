import { useEffect, useState } from "react";
import type { MessageImage } from "../../session/messageImages";
import { messageImages } from "../../session/messageImages";
import type { WorkspaceSession } from "../../session/workspaceSession";
import type { PixelSize } from "../../pixelSize";
import { decodeImage, type DecodedImage } from "../halfBlocks";
import type { GraphicsProtocol } from "./graphics";
import { imageViewerInner } from "./ImageViewer";
import { pressed, type KeyPress } from "./shortcuts";
import { messageGoneText } from "./statusTexts";

type Viewing = {
  conversationId: string;
  ts: string;
  /** The image showing; kept so the viewer still has its name if the message changes under it. */
  image: MessageImage;
};

/** How the image showing is getting on: its decoded pixels, or a failure; neither while it loads. */
type LoadedImage = { key: string; decoded?: DecodedImage; failed?: true };

const imageGoneText = "That image was removed.";

const viewingKey = ({ conversationId, ts, image }: Viewing) =>
  `${conversationId}:${ts}:${image.id}`;

/**
 * The image viewer: a popup showing one image of a message, with the
 * others a key away. It looks the message's images up again on every render
 * (`messageImages`) and downloads the one showing when it opens or steps to
 * it; a resize redraws the image it has. `cell` is the cell size in
 * pixels and `protocol` what draws the image (half-blocks when none), which
 * together decide how much of the image a download must cover; while
 * the terminal is still being `probing` for it nothing is downloaded.
 * `openAddress` opens the image's page in the browser, as `o` does. When the
 * message is deleted, or an edit removes the image showing, the viewer closes
 * as Esc does and `report` says why.
 */
export function useImageViewer({
  session,
  columns,
  rows,
  cell,
  protocol,
  probing = false,
  openAddress,
  report,
}: {
  session: WorkspaceSession;
  columns: number;
  rows: number;
  cell: PixelSize;
  protocol?: GraphicsProtocol;
  probing?: boolean;
  openAddress(address: string | undefined): void;
  report(message: string | undefined): void;
}) {
  const [viewing, setViewing] = useState<Viewing>();
  const [loaded, setLoaded] = useState<LoadedImage>();
  const key = viewing && viewingKey(viewing);
  const message = viewing && session.message(viewing.conversationId, viewing.ts);
  const isMessageGone = viewing !== undefined && (!message || message.isDeleted);
  const images = message && !message.isDeleted ? messageImages(message) : [];
  const index = viewing
    ? images.findIndex(({ id }) => id === viewing.image.id)
    : -1;
  const isImageGone = viewing !== undefined && !isMessageGone && index < 0;

  useEffect(() => {
    if (isMessageGone || isImageGone) {
      close();
      report(isMessageGone ? messageGoneText : imageGoneText);
    }
  }, [isMessageGone, isImageGone]);

  useEffect(() => {
    if (!viewing || key === undefined || probing) {
      return;
    }

    let current = true;
    const inner = imageViewerInner(columns, rows);
    const covering = protocol
      ? {
          width: inner.cols * cell.width,
          height: inner.rows * cell.height,
        }
      : { width: inner.cols, height: 2 * inner.rows };

    session
      .fetchImage(viewing.image.source, covering)
      .then(decodeImage)
      .then(
        (decoded) => current && setLoaded({ key, decoded }),
        () => current && setLoaded({ key, failed: true }),
      );

    return () => {
      current = false;
    };
  }, [key, probing]);

  function close() {
    setViewing(undefined);
    setLoaded(undefined);
  }

  function stepTo(next: number) {
    const image = images[next];

    if (viewing && image) {
      setViewing({ ...viewing, image });
    }
  }

  const here = loaded?.key === key ? loaded : undefined;

  return {
    isOpen: viewing !== undefined,
    /** The image showing. */
    image: viewing?.image,
    /** Where it is among the message's images, from 1, and how many there are. */
    position: Math.max(0, index) + 1,
    count: Math.max(1, images.length),
    decoded: here?.decoded,
    failed: here?.failed === true,
    /** Opens the viewer on an image of a message, the first one without `imageId`; does nothing when there is none. */
    open(conversationId: string, ts: string, imageId?: string) {
      const found = messageImages(
        session.message(conversationId, ts) ?? { files: [], body: undefined },
      );
      const image =
        imageId === undefined
          ? found[0]
          : found.find(({ id }) => id === imageId);

      if (image) {
        setViewing({ conversationId, ts, image });
      }
    },
    close,
    /** Handles a key while the viewer is open. */
    onKey(input: string, key: KeyPress) {
      if (pressed("imageViewer.close", input, key)) {
        close();
      } else if (pressed("imageViewer.previous", input, key)) {
        stepTo(Math.max(0, index - 1));
      } else if (pressed("imageViewer.next", input, key)) {
        stepTo(Math.min(images.length - 1, index + 1));
      } else if (pressed("imageViewer.browser", input, key)) {
        openAddress(viewing?.image.address);
      }
    },
  };
}

export type ImageViewerPopup = ReturnType<typeof useImageViewer>;
