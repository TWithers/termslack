import { expect, test } from "bun:test";
import { messageContent } from "../src/slack/convert/blocks";

test("a message keeps each file's details", () => {
  const { files } = messageContent({
    text: "",
    files: [
      {
        id: "F1",
        name: "photo.png",
        title: "A photo",
        mimetype: "image/png",
        size: 2048,
        permalink: "https://example.slack.com/files/U1/F1/photo.png",
        url_private: "https://files.slack.com/files-pri/T1-F1/photo.png",
        original_w: 1600,
        original_h: 900,
        thumb_360: "https://files.slack.com/files-tmb/T1-F1/photo_360.png",
        thumb_360_w: 360,
        thumb_360_h: 203,
        thumb_64: "https://files.slack.com/files-tmb/T1-F1/photo_64.png",
        thumb_64_w: 64,
        thumb_64_h: 36,
      },
    ],
  });

  expect(files).toEqual([
    {
      id: "F1",
      name: "photo.png",
      title: "A photo",
      mimeType: "image/png",
      size: 2048,
      isExternal: false,
      externalUrl: undefined,
      isUnavailable: false,
      isPartial: false,
      permalink: "https://example.slack.com/files/U1/F1/photo.png",
      privateUrl: "https://files.slack.com/files-pri/T1-F1/photo.png",
      thumbnails: [
        {
          url: "https://files.slack.com/files-tmb/T1-F1/photo_64.png",
          width: 64,
          height: 36,
        },
        {
          url: "https://files.slack.com/files-tmb/T1-F1/photo_360.png",
          width: 360,
          height: 203,
        },
      ],
      width: 1600,
      height: 900,
    },
  ]);
});

test("a file stored outside Slack keeps its outside address, and deleted, hidden and partial files are marked", () => {
  const { files } = messageContent({
    files: [
      {
        name: "Sheet",
        is_external: true,
        external_url: "https://docs.example.org/d/1",
        url_private: "https://docs.example.org/private/1",
      },
      { name: "gone", mode: "tombstone" },
      { name: "old", mode: "hidden_by_limit" },
      { name: "partial", file_access: "check_file_info" },
    ],
  });

  expect(files.map((file) => file.externalUrl)).toEqual([
    "https://docs.example.org/d/1",
    undefined,
    undefined,
    undefined,
  ]);
  expect(files.map((file) => file.isUnavailable)).toEqual([
    false,
    true,
    true,
    false,
  ]);
  expect(files.map((file) => file.isPartial)).toEqual([
    false,
    false,
    false,
    true,
  ]);
});

test("files without a name or title, and things that aren't files, are dropped", () => {
  const { files } = messageContent({
    files: [null, { name: 5 }, { id: "F1" }, { title: "Only a title" }],
  });

  expect(files.map((file) => file.title)).toEqual(["Only a title"]);
});

test("a partly described file is kept even with no name or title", () => {
  const { files } = messageContent({
    files: [{ id: "F1", file_access: "check_file_info" }],
  });

  expect(files).toHaveLength(1);
  expect(files[0]).toMatchObject({ id: "F1", isPartial: true });
});
