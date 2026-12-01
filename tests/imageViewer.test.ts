import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
} from "bun:test";
import chalk from "chalk";
import { type AppHarness, keys, startAppHarness } from "./support/appHarness";
import { type FakeSlack, waitFor } from "./support/fakeSlack";
import { background, foreground, png, solidPng } from "./support/images";
import { findPopup } from "./support/popup";
import { startOutsideHost, type OutsideHost } from "./support/outsideHost";
import { statusLine } from "./support/panes";
import { theme } from "../src/ui/theme";

const red = [255, 0, 0] as [number, number, number];
const green = [0, 255, 0] as [number, number, number];
const blue = [0, 0, 255] as [number, number, number];

/** An image's label as it is drawn: the space after ▣ doesn't break. */
const label = (name: string) => `[▣\u00a0${name}]`;

const hexRgb = (hex: string): [number, number, number] => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

const page = (id: string, name: string) =>
  `https://example.slack.com/files/U222222222/${id}/${name}`;

/** An uploaded image whose thumbnails (width, then the same height) and original fake Slack serves. */
function upload(
  slack: FakeSlack,
  id: string,
  name: string,
  thumbnails: number[] = [360],
) {
  return {
    id,
    name,
    mimetype: "image/png",
    filetype: "png",
    size: 2048,
    permalink: page(id, name),
    url_private: slack.fileUrl(`/files/${id}/original`),
    original_w: 2000,
    original_h: 2000,
    ...Object.fromEntries(
      thumbnails.flatMap((width) => [
        [`thumb_${width}`, slack.fileUrl(`/files/${id}/thumb_${width}`)],
        [`thumb_${width}_w`, width],
        [`thumb_${width}_h`, width],
      ]),
    ),
  };
}

const pdf = {
  id: "F9",
  name: "report.pdf",
  mimetype: "application/pdf",
  permalink: page("F9", "report.pdf"),
  url_private: "https://files.slack.com/files-pri/T1-F9/report.pdf",
};

const message = (ts: string, files: unknown[], extra = {}) => ({
  type: "message",
  user: "U222222222",
  text: "",
  files,
  ts,
  ...extra,
});

describe("the image viewer", () => {
  let app: AppHarness | undefined;
  let colourLevel: typeof chalk.level;
  const opened: string[] = [];

  beforeAll(() => {
    colourLevel = chalk.level;
    chalk.level = 3;
  });

  afterAll(() => {
    chalk.level = colourLevel;
  });

  afterEach(async () => {
    await app?.stop();
    app = undefined;
    opened.length = 0;
  });

  async function start(
    messages: (slack: FakeSlack) => unknown[],
    {
      prepare,
      waitFor: ready = "[▣",
      ...options
    }: {
      prepare?: (slack: FakeSlack) => void | Promise<void>;
      waitFor?: string;
      columns?: number;
      rows?: number;
      graphics?: { cellSize?: { width: number; height: number } };
    } = {},
  ) {
    app = await startAppHarness({
      columns: 100,
      rows: 30,
      ...options,
      openUrl: (url) => opened.push(url),
      prepare: async (slack) => {
        await prepare?.(slack);
        slack.respond("conversations.history", () => ({
          ok: true,
          messages: messages(slack),
          has_more: false,
        }));
      },
    });
    await app.waitForScreen("#general", 5000);
    await app.press(keys.enter);
    await app.waitForScreen(ready);
  }

  function whereIs(text: string): { column: number; row: number } {
    const lines = app!.screen().split("\n");
    const row = lines.findIndex((line) => line.includes(text));

    return { column: lines[row]!.indexOf(text), row };
  }

  async function click(text: string) {
    const { column, row } = whereIs(text);

    await app!.click(column + 1, row);
  }

  const viewer = (name: string) => findPopup(app!.screen(), name);

  test("an image file's label has ▣ before its name and other files' labels don't", async () => {
    await start((slack) => [
      message("1600000010.000001", [upload(slack, "F1", "chart.png"), pdf]),
    ]);

    expect(app!.screen()).toContain(`${label("chart.png")} [report.pdf]`);
  });

  test("clicking an image's label opens the viewer with the image's name on its border and no browser", async () => {
    await start(
      (slack) => [
        message("1600000010.000001", [upload(slack, "F1", "chart.png")]),
      ],
      {
        prepare: async (slack) =>
          slack.serveFile("/files/F1/thumb_360", await solidPng(4, 4, red)),
      },
    );
    await click(label("chart.png"));

    expect(viewer("chart.png")).toBeDefined();
    expect(opened).toEqual([]);
  });

  test("the viewer says Loading… and then draws the image in half-blocks in the image's colours", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const top = await png(2, 2, (_x, y) => (y === 0 ? red : blue));

    await start(
      (slack) => [
        message("1600000010.000001", [upload(slack, "F1", "chart.png")]),
      ],
      {
        prepare: (slack) =>
          slack.serveFile(
            "/files/F1/thumb_360",
            () =>
              new Response(
                new ReadableStream({
                  async start(controller) {
                    await held;
                    controller.enqueue(top);
                    controller.close();
                  },
                }),
              ),
          ),
      },
    );
    await click(label("chart.png"));

    expect(viewer("chart.png")!.rows.join("\n")).toContain("Loading…");

    release();
    await waitFor(() => !app!.screen().includes("Loading…"));

    const rows = app!.coloredScreen();
    const first = rows.find((row) => row.includes("▀"))!;
    const last = rows.findLast((row) => row.includes("▀"))!;

    expect(first).toContain(foreground(red));
    expect(first).toContain(background(red));
    expect(last).toContain(foreground(blue));
    expect(last).toContain(background(blue));
  });

  /** Fake Slack serving a solid PNG as each of these images' thumbnails. */
  const serveColours =
    (colours: Record<string, [number, number, number]>) =>
    async (slack: FakeSlack) => {
      for (const [id, colour] of Object.entries(colours)) {
        for (const width of [64, 160, 360, 720]) {
          slack.serveFile(
            `/files/${id}/thumb_${width}`,
            await solidPng(4, 4, colour),
          );
        }
      }
    };

  const twoImages = (slack: FakeSlack) => [
    message("1600000010.000001", [
      upload(slack, "F1", "first.png"),
      pdf,
      upload(slack, "F2", "second.png"),
    ]),
  ];

  const startWithTwo = () =>
    start(twoImages, { prepare: serveColours({ F1: red, F2: green }) });

  const bottomBorder = () => viewer("first.png")!.bottomBorder;

  test("the bottom border shows the count, the keys and the low-resolution note, and a single image has no count or arrows", async () => {
    await startWithTwo();
    await click(label("first.png"));

    expect(bottomBorder()).toContain(
      "1/2 · ←/→ · o browser · Esc close · low-resolution preview",
    );

    await app!.press(keys.escape);
    await app!.stop();
    await start(
      (slack) => [
        message("1600000010.000001", [upload(slack, "F1", "first.png")]),
      ],
      { prepare: serveColours({ F1: red }) },
    );
    await click(label("first.png"));

    expect(bottomBorder()).toContain(
      "o browser · Esc close · low-resolution preview",
    );
    expect(bottomBorder()).not.toContain("←/→");
    expect(bottomBorder()).not.toContain("1/1");
  });

  test("the viewer covers the screen but a two-cell margin", async () => {
    await startWithTwo();
    await click(label("first.png"));

    const popup = viewer("first.png")!;

    expect(popup.left).toBe(2);
    expect(popup.top).toBe(2);
    expect(popup.right).toBe(98);
    expect(popup.bottom).toBe(27);
  });

  test("v opens the viewer on the selected message's first image", async () => {
    await startWithTwo();
    await app!.press(keys.tab);
    await app!.press("v");

    expect(viewer("first.png")).toBeDefined();
    expect(bottomBorder()).toContain("1/2");
  });

  test("v on a message with no images changes nothing, the status line included", async () => {
    await start(
      () => [message("1600000010.000001", [pdf], { text: "just a pdf" })],
      { waitFor: "just a pdf" },
    );

    const before = app!.screen();

    await app!.press("v");

    expect(app!.screen()).toBe(before);
    expect(statusLine(app!.screen(), 32, 100)).toBe(
      statusLine(before, 32, 100),
    );
  });

  test("the arrows and h/l step through the message's images in order and stop at the ends", async () => {
    await startWithTwo();
    await click(label("first.png"));
    await app!.press(keys.left);

    expect(viewer("first.png")!.bottomBorder).toContain("1/2");

    await app!.press(keys.right);

    expect(viewer("second.png")!.bottomBorder).toContain("2/2");

    await app!.press("l");

    expect(viewer("second.png")!.bottomBorder).toContain("2/2");

    await app!.press("h");

    expect(viewer("first.png")!.bottomBorder).toContain("1/2");
  });

  test("clicking the second image's label opens the viewer on it, and stepping shows its colours", async () => {
    await startWithTwo();
    await click(label("second.png"));

    expect(viewer("second.png")!.bottomBorder).toContain("2/2");

    await waitFor(() =>
      app!.coloredScreen().some((row) => row.includes(foreground(green))),
    );
    await app!.press("h");
    await waitFor(() =>
      app!.coloredScreen().some((row) => row.includes(foreground(red))),
    );

    expect(viewer("first.png")).toBeDefined();
  });

  test("o opens the image's Slack page in the browser", async () => {
    await startWithTwo();
    await click(label("second.png"));
    await app!.press("o");

    expect(opened).toEqual([page("F2", "second.png")]);
  });

  test("Esc and a click outside close the viewer", async () => {
    await startWithTwo();
    await click(label("first.png"));
    await app!.press(keys.escape);

    expect(viewer("first.png")).toBeUndefined();

    await click(label("first.png"));
    await app!.click(0, 0);

    expect(viewer("first.png")).toBeUndefined();
  });

  test("clicks inside the viewer and the wheel change nothing", async () => {
    await startWithTwo();
    await click(label("first.png"));
    await app!.waitForScreen("1/2");

    const before = app!.screen();

    await app!.click(50, 10);
    await app!.wheel("down", 50, 10, 3);
    await app!.wheel("up", 50, 10);

    expect(app!.screen()).toBe(before);
  });

  test("the viewer keeps every key", async () => {
    await startWithTwo();
    await click(label("first.png"));

    const before = app!.screen();

    for (const key of ["j", "k", "r", "e", "d", "y", "?", "/", "q", "v"]) {
      await app!.press(key);
    }

    expect(app!.screen()).toBe(before);
  });

  test("a download that fails says so, and o still opens the image's page", async () => {
    await start(twoImages, {
      prepare: (slack) =>
        slack.serveFile(
          "/files/F1/thumb_360",
          () => new Response("no", { status: 500 }),
        ),
    });
    await click(label("first.png"));
    await app!.waitForScreen("Couldn't load this image");

    expect(app!.screen()).toContain("Press o to open it in the browser.");

    await app!.press("o");

    expect(opened).toEqual([page("F1", "first.png")]);
  });

  test("bytes that aren't an image say it couldn't be loaded", async () => {
    await start(twoImages, {
      prepare: (slack) =>
        slack.serveFile("/files/F1/thumb_360", new TextEncoder().encode("hi")),
    });
    await click(label("first.png"));
    await app!.waitForScreen("Couldn't load this image");
  });

  describe("which download", () => {
    const requested = (slack: FakeSlack) =>
      slack.fileRequests.map(({ path }) => path);

    /** A viewer too big for any of the thumbnails these tests use. */
    const huge = { columns: 200, rows: 60 };

    const startWith = (
      file: (slack: FakeSlack) => Record<string, unknown>,
      options: {
        columns?: number;
        rows?: number;
        graphics?: { cellSize?: { width: number; height: number } };
      } = {},
    ) =>
      start((slack) => [message("1600000010.000001", [file(slack)])], {
        ...options,
        prepare: async (slack) => {
          for (const path of [
            "/files/F1/thumb_64",
            "/files/F1/thumb_160",
            "/files/F1/thumb_720",
            "/files/F1/original",
          ]) {
            slack.serveFile(path, await solidPng(4, 4, red));
          }
        },
      });

    test("the smallest thumbnail that covers the viewer is requested", async () => {
      await startWith((slack) => upload(slack, "F1", "a.png", [64, 160, 720]), {
        rows: 100,
      });
      await click(label("a.png"));
      await waitFor(() => app!.slack.fileRequests.length > 0);

      expect(requested(app!.slack)).toEqual(["/files/F1/thumb_160"]);
    });

    test("half-blocks cover the viewer's cells by one and by two pixels, whatever the cell size", async () => {
      await startWith((slack) => upload(slack, "F1", "a.png", [64, 160, 720]), {
        graphics: { cellSize: { width: 8, height: 16 } },
      });
      await click(label("a.png"));
      await waitFor(() => app!.slack.fileRequests.length > 0);

      expect(requested(app!.slack)).toEqual(["/files/F1/thumb_64"]);
    });

    test("with no thumbnail big enough, the original is requested when it can be decoded", async () => {
      await startWith((slack) => upload(slack, "F1", "a.png", [64]), huge);
      await click(label("a.png"));
      await waitFor(() => app!.slack.fileRequests.length > 0);

      expect(requested(app!.slack)).toEqual(["/files/F1/original"]);
    });

    test("with no thumbnail big enough, a type that can't be decoded gets the largest thumbnail", async () => {
      await startWith((slack) => ({
        ...upload(slack, "F1", "a.heic", [64, 160]),
        mimetype: "image/heic",
      }), huge);
      await click(label("a.heic"));
      await waitFor(() => app!.slack.fileRequests.length > 0);

      expect(requested(app!.slack)).toEqual(["/files/F1/thumb_160"]);
    });

    test("an original over 20 MB isn't requested", async () => {
      await startWith((slack) => ({
        ...upload(slack, "F1", "a.png", [64, 160]),
        size: 21 * 1024 * 1024,
      }), huge);
      await click(label("a.png"));
      await waitFor(() => app!.slack.fileRequests.length > 0);

      expect(requested(app!.slack)).toEqual(["/files/F1/thumb_160"]);
    });
  });

  describe("who gets the token", () => {
    let outside: OutsideHost | undefined;

    afterEach(async () => {
      await outside?.stop();
      outside = undefined;
    });

    test("fake Slack's file address gets it", async () => {
      await startWithTwo();
      await click(label("first.png"));
      await waitFor(() => app!.slack.fileRequests.length > 0);

      expect(app!.slack.fileRequests[0]!.authorization).toBe(
        "Bearer xoxp-test",
      );
    });

    test("it is dropped on a redirect to another host, and the image still loads", async () => {
      outside = startOutsideHost();
      outside.serve("/moved.png", await solidPng(4, 4, blue));

      const where = outside.url("/moved.png");

      await start(twoImages, {
        prepare: (slack) =>
          slack.serveFile(
            "/files/F1/thumb_360",
            () => new Response(null, { status: 302, headers: { location: where } }),
          ),
      });
      await click(label("first.png"));
      await waitFor(() =>
        app!.coloredScreen().some((row) => row.includes(foreground(blue))),
      );

      expect(app!.slack.fileRequests[0]!.authorization).toBe(
        "Bearer xoxp-test",
      );
      expect(outside.requests).toEqual([
        { path: "/moved.png", authorization: undefined },
      ]);
    });

    test("once dropped it stays dropped: a redirect out of Slack and back gets no token on the way back", async () => {
      outside = startOutsideHost();

      const host = outside;

      await start(twoImages, {
        prepare: async (slack) => {
          host.redirect("/away.png", slack.fileUrl("/files/F1/back"));
          slack.serveFile(
            "/files/F1/thumb_360",
            () =>
              new Response(null, {
                status: 302,
                headers: { location: host.url("/away.png") },
              }),
          );
          slack.serveFile("/files/F1/back", await solidPng(4, 4, blue));
        },
      });
      await click(label("first.png"));
      await waitFor(() =>
        app!.coloredScreen().some((row) => row.includes(foreground(blue))),
      );

      expect(app!.slack.fileRequests).toEqual([
        { path: "/files/F1/thumb_360", authorization: "Bearer xoxp-test" },
        { path: "/files/F1/back", authorization: undefined },
      ]);
    });
  });

  describe("images in blocks and attachments", () => {
    let outside: OutsideHost | undefined;

    afterEach(async () => {
      await outside?.stop();
      outside = undefined;
    });

    const blockImage = (url: string, alt?: string) => ({
      type: "image",
      image_url: url,
      ...(alt ? { alt_text: alt } : {}),
    });

    /** A message whose body has a block image, then an attachment with an image and a thumbnail, then an uploaded image. */
    const mixed = (host: OutsideHost) => (slack: FakeSlack) => [
      message("1600000010.000001", [upload(slack, "F1", "file.png")], {
        text: "look",
        blocks: [blockImage(host.url("/block.png"), "Block pic")],
        attachments: [
          {
            fallback: "f",
            text: "preview",
            image_url: host.url("/image.png"),
            thumb_url: host.url("/thumb.png"),
          },
        ],
      }),
    ];

    async function startMixed() {
      outside = startOutsideHost();
      outside.serve("/block.png", await solidPng(4, 4, red));
      outside.serve("/image.png", await solidPng(4, 4, green));
      outside.serve("/thumb.png", await solidPng(4, 4, blue));
      await start(mixed(outside), {
        prepare: serveColours({ F1: [255, 255, 0] }),
      });
    }

    test("they draw as ▣ labels with no address", async () => {
      await startMixed();

      const screen = app!.screen();

      expect(screen).toContain(label("Block\u00a0pic"));
      expect(screen).toContain(label("Image"));
      expect(screen).toContain(label("Thumbnail"));
      expect(screen).not.toContain("127.0.0.1:");
    });

    test("they use the file colour and highlight under the pointer", async () => {
      await startMixed();

      const { column, row } = whereIs(label("Block\u00a0pic"));
      const coloured = () => app!.coloredScreen()[row]!;

      expect(coloured()).toContain(foreground(hexRgb(theme.fileText)));

      await app!.hover(column + 2, row);

      expect(coloured()).toContain(background(hexRgb(theme.buttonHoverBackground)));
    });

    test("clicking one selects its message and opens the viewer on it", async () => {
      await startMixed();
      await click(label("Thumbnail"));

      expect(viewer("Thumbnail")!.bottomBorder).toContain("3/4");

      await waitFor(() =>
        app!.coloredScreen().some((row) => row.includes(foreground(blue))),
      );
    });

    test("v starts at the first image in drawn order, and the arrows go blocks, attachments, then files", async () => {
      await startMixed();
      await app!.press(keys.tab);
      await app!.press("v");

      expect(viewer("Block pic")!.bottomBorder).toContain("1/4");

      await app!.press(keys.right);

      expect(viewer("Image")!.bottomBorder).toContain("2/4");

      await app!.press(keys.right);

      expect(viewer("Thumbnail")!.bottomBorder).toContain("3/4");

      await app!.press(keys.right);

      expect(viewer("file.png")!.bottomBorder).toContain("4/4");
    });

    test("o opens the outside image's own address", async () => {
      await startMixed();
      await click(label("Block\u00a0pic"));
      await app!.press("o");

      expect(opened).toEqual([outside!.url("/block.png")]);
    });

    test("an outside image is fetched from its address with no token", async () => {
      await startMixed();
      await click(label("Block\u00a0pic"));
      await waitFor(() =>
        app!.coloredScreen().some((row) => row.includes(foreground(red))),
      );

      expect(outside!.requests).toEqual([
        { path: "/block.png", authorization: undefined },
      ]);
    });

    test("an outside image that redirects to Slack's file host gets no token there either, and still loads", async () => {
      outside = startOutsideHost();

      const host = outside;

      await start(
        (slack) => {
          host.redirect("/moved.png", slack.fileUrl("/files/R/image"));

          return [
            message("1600000010.000001", [], {
              blocks: [blockImage(host.url("/moved.png"), "Moved")],
            }),
          ];
        },
        {
          prepare: async (slack) =>
            slack.serveFile("/files/R/image", await solidPng(4, 4, blue)),
        },
      );
      await click(label("Moved"));
      await waitFor(() =>
        app!.coloredScreen().some((row) => row.includes(foreground(blue))),
      );

      expect(app!.slack.fileRequests).toEqual([
        { path: "/files/R/image", authorization: undefined },
      ]);
    });

    test("an outside image that redirects to a Slack Web API address makes no call as the user", async () => {
      outside = startOutsideHost();

      const host = outside;

      await start((slack) => {
        host.redirect(
          "/moved.png",
          `${slack.apiUrl}chat.postMessage?channel=C1&text=hello`,
        );

        return [
          message("1600000010.000001", [], {
            blocks: [blockImage(host.url("/moved.png"), "Sneaky")],
          }),
        ];
      });
      await click(label("Sneaky"));
      await app!.waitForScreen("Couldn't load this image");

      expect(
        app!.slack.calls.filter((call) => call.token !== undefined && call.method === "chat.postMessage"),
      ).toEqual([]);
    });
  });

  test("viewing the same image twice downloads it once", async () => {
    await startWithTwo();
    await click(label("first.png"));
    await app!.waitForScreen("1/2");
    await waitFor(() =>
      app!.coloredScreen().some((row) => row.includes(foreground(red))),
    );
    await app!.press(keys.escape);
    await click(label("first.png"));
    await waitFor(() =>
      app!.coloredScreen().some((row) => row.includes(foreground(red))),
    );

    expect(app!.slack.fileRequests).toHaveLength(1);
  });

  const imageWidth = () =>
    Bun.stripANSI(
      app!.coloredScreen().find((row) => row.includes("▀")) ?? "",
    ).match(/▀+/)?.[0].length;
  const imageRows = () =>
    app!.coloredScreen().filter((row) => row.includes("▀")).length;

  test("resizing redraws the image at the new size without downloading again", async () => {
    await startWithTwo();
    await click(label("first.png"));
    await waitFor(() => imageRows() > 0);

    expect(imageRows()).toBe(24);

    await app!.resize(60, 20);
    await waitFor(() => imageRows() === 14);

    expect(imageRows()).toBe(14);
    expect(app!.slack.fileRequests).toHaveLength(1);
  });

  test("the image is shaped for the cell size the app is given", async () => {
    await startWithTwo();
    await click(label("first.png"));
    await waitFor(() => imageRows() > 0);

    expect(imageWidth()).toBe(48);
    expect(imageRows()).toBe(24);

    await app!.stop();
    await start(twoImages, {
      prepare: serveColours({ F1: red }),
      graphics: { cellSize: { width: 8, height: 8 } },
    });
    await click(label("first.png"));
    await waitFor(() => imageRows() > 0);

    expect(imageWidth()).toBe(24);
    expect(imageRows()).toBe(24);
  });

  test("transparent pixels show the popup's background", async () => {
    await start(twoImages, {
      prepare: async (slack) =>
        slack.serveFile("/files/F1/thumb_360", await solidPng(4, 4, [0, 0, 0, 0])),
    });
    await click(label("first.png"));
    await waitFor(() => imageRows() > 0);

    const [red_, green_, blue_] = [1, 3, 5].map((at) =>
      Number.parseInt(theme.popupBackground.slice(at, at + 2), 16),
    );
    const row = app!.coloredScreen().find((line) => line.includes("▀"))!;

    expect(row).toContain(`\u001b[38;2;${red_};${green_};${blue_}m`);
    expect(row).toContain(`\u001b[48;2;${red_};${green_};${blue_}m`);
  });

  test("the viewer works from the thread pane too", async () => {
    const parentTs = "1600000000.000001";

    await start(
      () => [
        message(parentTs, [], {
          text: "parent",
          thread_ts: parentTs,
          reply_count: 1,
        }),
      ],
      {
        columns: 160,
        waitFor: "1 reply",
        prepare: async (slack) => {
          await serveColours({ F1: red })(slack);
          slack.respond("conversations.replies", () => ({
            ok: true,
            messages: [
              message(parentTs, [], {
                text: "parent",
                thread_ts: parentTs,
                reply_count: 1,
              }),
              message("1600000020.000001", [upload(slack, "F1", "reply.png")], {
                thread_ts: parentTs,
              }),
            ],
            has_more: false,
          }));
        },
      },
    );
    await click("1 reply");
    await app!.waitForScreen(label("reply.png"));
    await app!.press("v");

    expect(viewer("reply.png")).toBeDefined();

    await app!.press(keys.escape);
    await click(label("reply.png"));

    expect(viewer("reply.png")).toBeDefined();
  });

  test("in the search results, v and clicking a label open nothing", async () => {
    await start(twoImages, {
      prepare: (slack) => {
        slack.respond("search.messages", () => ({
          ok: true,
          messages: {
            total: 1,
            paging: { count: 1, total: 1, page: 1, pages: 1 },
            matches: [
              {
                channel: { id: "C012AB3CD", name: "general", is_channel: true },
                type: "message",
                user: "U222222222",
                ts: "1700000300.000100",
                text: "proton",
                files: [upload(slack, "F1", "found.png")],
                permalink: "https://example.slack.com/archives/C012AB3CD/p1",
              },
            ],
          },
        }));
      },
    });
    await app!.press("/");
    for (const character of "proton") {
      await app!.press(character);
    }
    await app!.press(keys.enter);
    await app!.waitForScreen(label("found.png"));
    await app!.press("v");
    await click(label("found.png"));

    expect(viewer("found.png")).toBeUndefined();
    expect(viewer("first.png")).toBeUndefined();
    expect(app!.slack.fileRequests).toEqual([]);
  });

  describe("changes to the message", () => {
    const ts = "1600000010.000001";
    const event = (event: Record<string, unknown>) => ({
      type: "event_callback",
      event: {
        type: "message",
        channel: "C012AB3CD",
        channel_type: "channel",
        ...event,
      },
    });
    const edit = (files: unknown[]) =>
      app!.sendEvents(
        event({
          subtype: "message_changed",
          message: message(ts, files, { edited: { user: "U222222222" } }),
        }),
      );
    const status = () => statusLine(app!.screen(), 32, 100);

    test("deleting the message closes the viewer and the status line says so", async () => {
      await startWithTwo();
      await click(label("first.png"));
      await app!.sendEvents(
        event({ subtype: "message_deleted", deleted_ts: ts }),
      );

      await waitFor(() => viewer("first.png") === undefined);

      expect(status()).toContain("That message has been deleted.");
    });

    test("an edit that removes the image showing closes the viewer and the status line says so", async () => {
      await startWithTwo();
      await click(label("second.png"));
      await edit([upload(app!.slack, "F1", "first.png"), pdf]);

      await waitFor(() => viewer("second.png") === undefined);

      expect(status()).toContain("That image was removed.");
    });

    test("an edit that keeps the image showing leaves the viewer on it, counting the new list", async () => {
      await startWithTwo();
      await click(label("first.png"));
      await edit([
        upload(app!.slack, "F3", "third.png"),
        upload(app!.slack, "F1", "first.png"),
        upload(app!.slack, "F2", "second.png"),
      ]);

      expect(viewer("first.png")!.bottomBorder).toContain("2/3");

      await app!.press(keys.left);

      expect(viewer("third.png")!.bottomBorder).toContain("1/3");

      await edit([upload(app!.slack, "F3", "third.png")]);

      expect(viewer("third.png")).toBeDefined();
      expect(viewer("third.png")!.bottomBorder).not.toContain("/");
    });

    test("a new message in the conversation leaves the viewer as it was", async () => {
      await startWithTwo();
      await click(label("second.png"));
      await app!.sendEvents(
        event({ ...message("1600000020.000001", [], { text: "hello" }) }),
      );
      await waitFor(
        () =>
          app!.session.message("C012AB3CD", "1600000020.000001") !== undefined,
      );

      expect(viewer("second.png")!.bottomBorder).toContain("2/2");
      expect(status()).not.toContain("removed");
      expect(status()).not.toContain("deleted");
    });
  });

  test("the help screen lists v under both panes and the viewer's keys under Image viewer", async () => {
    await startWithTwo();
    await app!.press("?");

    const seen: string[] = [];

    for (let page = 0; page < 40; page++) {
      seen.push(app!.screen());
      await app!.press(keys.pageDown);
    }

    const help = seen.join("\n");

    expect(help.match(/View the selected message's first image/g)).toHaveLength(
      2,
    );
    expect(help).toContain("Image viewer");
    expect(help).toContain("Show the message's previous image");
    expect(help).toContain("Show the message's next image");
    expect(help).toContain("Open the image's Slack page in the browser");
  });
});
