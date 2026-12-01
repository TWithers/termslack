import type { ImageSource } from "../slack/imageFetcher";
import type { MessageContent, MessageFile } from "./events";
import type { SpanAction } from "./content";

/** What a file is called: its name, else its title, else `file` (a partly described file before its details arrive). */
export function fileName(file: MessageFile): string {
  return file.name ?? file.title ?? "file";
}

/** The names of a message's files, as plain text: `[files: a.png, b.pdf]`; empty when it has none. */
export function fileNamesText(content: Pick<MessageContent, "files">): string {
  return content.files.length > 0
    ? `[files: ${content.files.map(fileName).join(", ")}]`
    : "";
}

/**
 * What clicking a file's label does: open its address, which is its own for a
 * file stored outside Slack and its Slack page otherwise. A deleted, hidden or
 * partly described file has no page worth opening, so its label does nothing.
 */
export function fileAction(file: MessageFile): SpanAction | undefined {
  if (file.isUnavailable || file.isPartial) {
    return undefined;
  }

  const url = file.isExternal ? file.externalUrl : file.permalink;

  return url === undefined ? undefined : { url };
}

/** A file the viewer can show: it has an id to tell it from the message's other images. */
export type ImageFile = MessageFile & { id: string };

/** Whether a file is an image the viewer can show: Slack made thumbnails of it, and it isn't deleted, hidden or partly described. */
export function isImageFile(file: MessageFile): file is ImageFile {
  return (
    file.id !== undefined &&
    file.thumbnails.length > 0 &&
    !file.isUnavailable &&
    !file.isPartial
  );
}

/** What to download to show an image file: Slack's thumbnails, and its original behind the login. */
export function imageSourceOf(file: ImageFile): ImageSource {
  return {
    kind: "slackFile",
    thumbnails: file.thumbnails,
    originalUrl: file.privateUrl,
    mimeType: file.mimeType,
    size: file.size,
  };
}
