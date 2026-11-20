import type { ContentBlock } from "./content";
import type { ImageSource } from "../slack/imageFetcher";
import type { MessageContent } from "./events";
import { fileName, isImageFile } from "./messageFiles";

/** One picture of a message that the image viewer can show. */
export type MessageImage = {
  /** Tells the message's images apart: the file's id, or the address of an outside image. */
  id: string;
  name: string;
  /** What to download to show it. */
  source: ImageSource;
  /** Where `o` takes the user: an uploaded image's page in Slack, an outside image's own address. */
  address?: string;
};

/** The images of blocks in the order they are drawn, those inside attachments and fields included. */
function bodyImages(blocks: ContentBlock[]): MessageImage[] {
  return blocks.flatMap((block): MessageImage[] => {
    switch (block.kind) {
      case "image":
        return [
          {
            id: block.address,
            name: block.name,
            source: { kind: "outside", url: block.address },
            address: block.address,
          },
        ];
      case "fields":
        return block.fields.flatMap((field) => bodyImages(field.blocks));
      case "attachment":
        return bodyImages([...block.pretext, ...block.blocks]);
      default:
        return [];
    }
  });
}

/**
 * A message's images in the order the viewer steps through them: first the
 * images of its body (blocks and attachments, as they are drawn, top to
 * bottom; an address shown twice counts once), then the files that are images. Clicks on labels, `v` and the
 * viewer's arrows all go by this list.
 */
export function messageImages(
  content: Pick<MessageContent, "files" | "body">,
): MessageImage[] {
  const files = content.files.flatMap((file): MessageImage[] =>
    isImageFile(file)
      ? [
          {
            id: file.id!,
            name: fileName(file),
            source: {
              kind: "slackFile",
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

  const inBody = bodyImages(content.body ?? []).filter(
    (image, index, all) => all.findIndex(({ id }) => id === image.id) === index,
  );

  return [...inBody, ...files];
}
