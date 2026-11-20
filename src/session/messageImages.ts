import type { ImageSource } from "../slack/imageFetcher";
import type { MessageContent } from "./events";
import { fileName, isImageFile } from "./messageFiles";

/** One picture of a message that the image viewer can show. */
export type MessageImage = {
  /** Tells the message's images apart: the file's id. */
  id: string;
  name: string;
  /** What to download to show it. */
  source: ImageSource;
  /** Where `o` takes the user: the image's page in Slack. */
  address?: string;
};

/**
 * A message's images in the order the viewer steps through them: the files
 * that are images, in order. Clicks on labels, `v` and the viewer's arrows
 * all go by this list.
 */
export function messageImages(
  content: Pick<MessageContent, "files">,
): MessageImage[] {
  return content.files.flatMap((file) =>
    isImageFile(file)
      ? [
          {
            id: file.id!,
            name: fileName(file),
            source: {
              kind: "slackFile" as const,
              thumbnails: file.thumbnails,
              originalUrl: file.privateUrl,
              mimeType: file.mimeType,
              size: file.size,
            },
            address: file.permalink,
          },
        ]
      : [],
  );
}
