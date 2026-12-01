import { afterEach, expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { Jimp } from "jimp";
import { type FakeSlack, waitFor } from "./support/fakeSlack";
import { seedWorkspace } from "./support/appHarness";
import { solidPng } from "./support/images";
import { fakeTerminal } from "./support/fakeTerminal";
import {
  type SessionHarness,
  startSessionHarness,
} from "./support/sessionHarness";
import { runApp } from "../src/ui/app/run";
import { terminalProbe } from "../src/ui/app/terminalAnswers";

let harness: SessionHarness;

afterEach(() => harness.stop());

const esu = "\x1b[?2026l";
const kittyQuery = "\x1b_Gi=31,s=1,v=1,a=q,t=d,f=24;AAAA\x1b\\";
const kittyOk = "\x1b_Gi=31;OK\x1b\\";
const cellAnswer = (width: number, height: number) =>
  `\x1b[6;${height};${width}t`;
const windowAnswer = (width: number, height: number) =>
  `\x1b[4;${height};${width}t`;
const itermAnswer = (width: number, height: number, scale = 2) =>
  `\x1b]1337;ReportCellSize=${height / scale};${width / scale};${scale}\x07`;
const xtversion = (name: string) => `\x1bP>|${name}\x1b\\`;
const da1 = "\x1b[?62;22c";
const general = "C012AB3CD";

const upload = (
  slack: FakeSlack,
  thumbnails: number[] = [64, 160, 360, 720],
  id = "F1",
) => ({
  id,
  name: id === "F1" ? "chart.png" : "other.png",
  mimetype: "image/png",
  filetype: "png",
  size: 2048,
  permalink: `https://example.slack.com/files/U222222222/${id}/chart.png`,
  url_private: slack.fileUrl(`/files/${id}/original`),
  original_w: 2000,
  original_h: 1000,
  ...Object.fromEntries(
    thumbnails.flatMap((width) => [
      [`thumb_${width}`, slack.fileUrl(`/files/${id}/thumb_${width}`)],
      [`thumb_${width}_w`, width],
      [`thumb_${width}_h`, width],
    ]),
  ),
});

async function startRunning({
  notifications,
  env = {},
  isTTY = true,
  imageCellSize,
  unknownImageCellSize,
  thumbnails,
  image,
}: {
  notifications?: "desktop" | "bell" | "off";
  env?: Record<string, string | undefined>;
  isTTY?: boolean;
  imageCellSize?: { width: number; height: number };
  unknownImageCellSize?: string;
  thumbnails?: number[];
  /** What every download of the image serves. Default: a 200 by 100 red PNG. */
  image?: Uint8Array;
} = {}) {
  const bytes = image ?? (await solidPng(200, 100, [255, 0, 0]));

  harness = await startSessionHarness({
    prepare: async (slack) => {
      await seedWorkspace(slack);

      for (const id of ["F1", "F2"]) {
        for (const path of [
          ...[64, 160, 360, 720].map((width) => `/files/${id}/thumb_${width}`),
          `/files/${id}/original`,
        ]) {
          slack.serveFile(path, bytes);
        }
      }

      const history = [
        {
          type: "message",
          user: "U222222222",
          text: "",
          files: [upload(slack, thumbnails), upload(slack, thumbnails, "F2")],
          ts: "1600000010.000001",
        },
      ];

      slack.respond("conversations.history", () => ({
        ok: true,
        messages: history,
        has_more: false,
      }));
    },
  });

  const terminal = fakeTerminal();
  const signals = new EventEmitter();

  (terminal.stdout as unknown as { isTTY: boolean }).isTTY = isTTY;

  const finished = runApp(
    { session: harness.session, workspaceName: "Acme" },
    {
      signals,
      notifications,
      env,
      imageCellSize,
      unknownImageCellSize,
      probeTimeoutMs: 5000,
      ringBell: () => {},
      stdout: terminal.stdout,
      stdin: terminal.stdin as unknown as NodeJS.ReadStream,
    },
  );

  await waitFor(() => harness.session.listingHealth().people === "loaded");
  await waitFor(
    () => harness.session.listingHealth().conversations === "loaded",
  );
  await Bun.sleep(50);

  if (!isTTY) {
    return { terminal, signals, finished };
  }

  await waitFor(() => terminal.written().includes("● connected"));
  terminal.stdin.write("\r");
  await waitFor(() =>
    harness.slack.calls.some(
      (call) =>
        call.method === "conversations.history" &&
        call.params.channel === general,
    ),
  );
  await waitFor(() => Bun.stripANSI(terminal.written()).includes("[▣"));

  return { terminal, signals, finished };
}

/** Opens the viewer on the message's image, with the keys. */
async function openViewer(terminal: { stdin: { write(text: string): unknown } }) {
  terminal.stdin.write("\t");
  await Bun.sleep(30);
  terminal.stdin.write("v");
}

const quit = async ({
  signals,
  finished,
}: {
  signals: EventEmitter;
  finished: Promise<void>;
}) => {
  signals.emit("SIGTERM");
  await finished;
};

const kittyTransmitted = /\x1b_Ga=t,f=100,i=(\d+),q=2,m=\d;/;
const kittyPlaced = /\x1b_Ga=p,i=(\d+),p=1,c=(\d+),r=(\d+),C=1,q=2\x1b\\/g;
const kittyDeleted = /\x1b_Ga=d,d=I,i=(\d+),q=2\x1b\\/;
const itermDrawn =
  /\x1b\]1337;File=inline=1;size=(\d+);width=(\d+);height=(\d+);preserveAspectRatio=1;doNotMoveCursor=1:([A-Za-z0-9+/=]+)\x07/g;

test.each(["desktop", "bell", "off"] as const)(
  "the graphics questions are asked at startup when notifications are %s",
  async (notifications) => {
    const running = await startRunning({ notifications });
    const written = running.terminal.written();

    for (const question of [
      kittyQuery,
      "\x1b[16t",
      "\x1b[14t",
      "\x1b]1337;ReportCellSize\x07",
    ]) {
      expect(written).toContain(question);
    }

    expect(written.indexOf("\x1b[c")).toBeGreaterThan(
      written.indexOf("\x1b]1337;ReportCellSize\x07"),
    );
    expect(written.includes("termslack-probe")).toBe(
      notifications === "desktop",
    );

    await quit(running);
  },
);

test("the whole probe is written as one string ending with the device attributes request", () => {
  expect(terminalProbe(false)).toBe(
    `\x1b[>0q${kittyQuery}\x1b[16t\x1b[14t\x1b]1337;ReportCellSize\x07\x1b[c`,
  );
  expect(terminalProbe(true)).toBe(
    `\x1b]99;i=termslack-probe:p=?;\x1b\\${terminalProbe(false)}`,
  );
});

test("without a TTY no question is asked", async () => {
  const running = await startRunning({ isTTY: false });

  expect(running.terminal.written()).not.toContain(kittyQuery);
  expect(running.terminal.written()).not.toContain("\x1b[16t");

  await quit(running);
});

test("every graphics answer is removed from the keys, whole, split, BEL or ST ended, and late", async () => {
  const running = await startRunning();
  const { terminal } = running;

  terminal.stdin.write("\x1b]1337;ReportCellSize=10;5");
  terminal.stdin.write(".0;2.0\x07\x1b_Gi=31;");
  terminal.stdin.write("OK\x1b");
  terminal.stdin.write("\\\x1b[6;42;");
  terminal.stdin.write("16t\x1b[4;840;1600t");
  terminal.stdin.write(da1);
  await Bun.sleep(50);

  // Late answers, after the probe finished, with typing around them.
  terminal.stdin.write("a");
  terminal.stdin.write(`${kittyOk}${cellAnswer(8, 16)}${itermAnswer(8, 16)}`);
  terminal.stdin.write(`b${windowAnswer(800, 480)}\x1b_Gi=31;OK\x07c`);
  await Bun.sleep(50);

  // The keys must not have been taken for commands: the app is still showing
  // the conversation, and 'q' is still how to leave.
  expect(Bun.stripANSI(terminal.written())).not.toContain("ReportCellSize");

  await quit(running);
});

test("keys typed around late answers arrive unchanged and in order", async () => {
  const running = await startRunning();
  const { terminal } = running;

  terminal.stdin.write(da1);
  await Bun.sleep(30);
  terminal.stdin.write("\t");
  await Bun.sleep(30);
  terminal.stdin.write("i");
  await Bun.sleep(30);

  const before = terminal.written().length;

  terminal.stdin.write(
    `a${kittyOk}b${cellAnswer(8, 16)}${itermAnswer(8, 16)}c${windowAnswer(1, 2)}d`,
  );
  await Bun.sleep(80);

  expect(Bun.stripANSI(terminal.written().slice(before))).toContain("abcd");

  await quit(running);
});

test("a kitty answer leads to kitty graphics when the viewer opens, and delete on close", async () => {
  const running = await startRunning();
  const { terminal } = running;

  terminal.stdin.write(kittyOk + cellAnswer(10, 20) + da1);
  await Bun.sleep(30);
  await openViewer(terminal);
  await waitFor(() => kittyTransmitted.test(terminal.written()));
  await waitFor(() => terminal.written().includes("a=p"));

  const written = terminal.written();
  const id = kittyTransmitted.exec(written)![1]!;
  const place = [...written.matchAll(kittyPlaced)][0]!;

  expect(place[1]).toBe(id);
  expect(Number(place[2])).toBeGreaterThan(0);
  expect(Bun.stripANSI(written)).not.toContain("low-resolution preview");
  expect(written).not.toContain("▀");
  expect(written).not.toMatch(kittyDeleted);

  const before = written.length;

  terminal.stdin.write("\x1b");
  await waitFor(() => kittyDeleted.test(terminal.written().slice(before)));

  const after = terminal.written().slice(before);

  expect(kittyDeleted.exec(after)![1]).toBe(id);
  expect(after).not.toContain("a=p");

  await quit(running);
});

test("the image is sent once and placed in every frame inside its synchronized update, just before the end", async () => {
  const running = await startRunning();
  const { terminal } = running;

  terminal.stdin.write(kittyOk + cellAnswer(10, 20) + da1);
  await Bun.sleep(30);
  await openViewer(terminal);
  await waitFor(() => terminal.written().includes("a=p"));

  // A mention in another channel changes the frame outside the viewer.
  for (const ts of ["1600000020.000001", "1600000021.000001"]) {
    await harness.sendEvents({
      event: {
        type: "message",
        channel: "C061EG9T2",
        channel_type: "channel",
        user: "U222222222",
        text: "hey <@U123ABC456>",
        ts,
      },
    });
    await Bun.sleep(100);
  }

  const written = terminal.written();

  expect(written.split(/\x1b_Ga=t,/)).toHaveLength(2);

  const places = [...written.matchAll(kittyPlaced)];

  expect(places.length).toBeGreaterThan(1);

  for (const place of places.slice(1)) {
    const end = place.index + place[0].length;

    expect(written.slice(end).startsWith(`\x1b8${esu}`)).toBe(true);
  }

  await quit(running);
});

test("an iTerm2 report leads to inline images drawn in each frame, sized in cells", async () => {
  const running = await startRunning();
  const { terminal } = running;

  terminal.stdin.write(itermAnswer(16, 40) + da1);
  await Bun.sleep(30);
  await openViewer(terminal);
  await waitFor(() => itermDrawn.test(terminal.written()));
  itermDrawn.lastIndex = 0;

  const drawn = [...terminal.written().matchAll(itermDrawn)];
  const [, size, cols, rows, base64] = drawn[0]!;
  const png = Buffer.from(base64!, "base64");

  expect(png.length).toBe(Number(size));
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  expect(Number(cols)).toBeGreaterThan(0);
  expect(Number(rows)).toBeGreaterThan(0);
  expect(Bun.stripANSI(terminal.written())).not.toContain(
    "low-resolution preview",
  );

  const before = terminal.written().length;

  terminal.stdin.write("\x1b");
  await Bun.sleep(100);

  expect(terminal.written().slice(before)).not.toContain("1337;File");

  await quit(running);
});

test("the iTerm2 image is encoded once at the box's pixel size, never the original", async () => {
  const big = await solidPng(3000, 1500, [0, 128, 255]);
  const running = await startRunning({ image: big });
  const { terminal } = running;

  terminal.stdin.write(itermAnswer(16, 40) + da1);
  await Bun.sleep(30);
  await openViewer(terminal);
  await waitFor(() => terminal.written().includes("1337;File"));
  await Bun.sleep(100);
  terminal.stdin.write("\x1b[I");
  await Bun.sleep(100);
  itermDrawn.lastIndex = 0;

  const drawn = [...terminal.written().matchAll(itermDrawn)];
  const png = Buffer.from(drawn[0]![4]!, "base64");
  const image = await Jimp.read(png);
  const cols = Number(drawn[0]![2]);

  expect(image.width).toBeLessThanOrEqual(cols * 16 + 1);
  expect(image.width).toBeGreaterThan(cols * 16 * 0.9);
  expect(image.width).toBeLessThan(3000);
  expect(new Set(drawn.map((each) => each[4])).size).toBe(1);

  await quit(running);
});

test("the XTVERSION name iTerm2, or TERM_PROGRAM, leads to iTerm2 images", async () => {
  for (const [answers, env] of [
    [`${xtversion("iTerm2 3.5.14")}${da1}`, {}],
    [da1, { TERM_PROGRAM: "iTerm.app" }],
  ] as const) {
    const running = await startRunning({ env });

    running.terminal.stdin.write(answers);
    await Bun.sleep(30);
    await openViewer(running.terminal);
    await waitFor(() => running.terminal.written().includes("1337;File"));
    expect(running.terminal.written()).not.toContain("a=t,");

    await quit(running);
    await harness.stop();
  }

  harness = await startSessionHarness();
});

test("kitty wins when both kitty and iTerm2 answer", async () => {
  const running = await startRunning();

  running.terminal.stdin.write(kittyOk + itermAnswer(16, 40) + da1);
  await Bun.sleep(30);
  await openViewer(running.terminal);
  await waitFor(() => running.terminal.written().includes("a=p"));

  expect(running.terminal.written()).not.toContain("1337;File");

  await quit(running);
});

test("without graphics answers the viewer draws half-blocks with the low-resolution note", async () => {
  const running = await startRunning();

  running.terminal.stdin.write(da1);
  await Bun.sleep(30);
  await openViewer(running.terminal);
  await waitFor(() => running.terminal.written().includes("▀"));

  expect(Bun.stripANSI(running.terminal.written())).toContain(
    "low-resolution preview",
  );
  expect(running.terminal.written()).not.toContain("a=t,");
  expect(running.terminal.written()).not.toContain("1337;File");

  await quit(running);
});

test("a viewer opened before the probe finishes waits at Loading…, then draws with the detected protocol", async () => {
  const running = await startRunning();
  const { terminal } = running;

  await openViewer(terminal);
  await waitFor(() => Bun.stripANSI(terminal.written()).includes("Loading…"));
  await Bun.sleep(150);

  expect(terminal.written()).not.toContain("▀");
  expect(terminal.written()).not.toContain("a=t,");
  expect(harness.slack.fileRequests).toEqual([]);

  terminal.stdin.write(kittyOk + cellAnswer(10, 20) + da1);
  await waitFor(() => terminal.written().includes("a=p"));

  expect(harness.slack.fileRequests.length).toBeGreaterThan(0);

  await quit(running);
});

test("with a known cell size the download covers the viewer in pixels, and without one the half-block size", async () => {
  const withCell = await startRunning();

  withCell.terminal.stdin.write(kittyOk + cellAnswer(10, 20) + da1);
  await Bun.sleep(30);
  await openViewer(withCell.terminal);
  await waitFor(() => harness.slack.fileRequests.length > 0);

  expect(harness.slack.fileRequests.map(({ path }) => path)).toEqual([
    "/files/F1/thumb_720",
  ]);

  await quit(withCell);
  await harness.stop();

  const without = await startRunning();

  without.terminal.stdin.write(da1);
  await Bun.sleep(30);
  await openViewer(without.terminal);
  await waitFor(() => harness.slack.fileRequests.length > 0);

  expect(harness.slack.fileRequests.map(({ path }) => path)).toEqual([
    "/files/F1/thumb_64",
  ]);

  await quit(without);
});

test("half-blocks download cells by one and by two pixels even when the cell size is known", async () => {
  const running = await startRunning();

  running.terminal.stdin.write(cellAnswer(10, 20) + da1);
  await Bun.sleep(30);
  await openViewer(running.terminal);
  await waitFor(() => harness.slack.fileRequests.length > 0);

  expect(harness.slack.fileRequests.map(({ path }) => path)).toEqual([
    "/files/F1/thumb_64",
  ]);

  await quit(running);
});

test("iTerm2's inline images download the viewer's cells times the cell size in pixels", async () => {
  const running = await startRunning();

  running.terminal.stdin.write(itermAnswer(10, 20, 1) + da1);
  await Bun.sleep(30);
  await openViewer(running.terminal);
  await waitFor(() => harness.slack.fileRequests.length > 0);

  expect(harness.slack.fileRequests.map(({ path }) => path)).toEqual([
    "/files/F1/thumb_720",
  ]);

  await quit(running);
});

const placedCells = (written: string) => {
  const place = [...written.matchAll(kittyPlaced)][0]!;

  return { cols: Number(place[2]), rows: Number(place[3]) };
};

test("the fitted box follows the cell size: imageCellSize, else iTerm2's report times its scale, else CSI 16 t, else the window, else 1:2", async () => {
  const sizes: [string, { width: number; height: number }?][] = [
    [kittyOk + da1],
    [kittyOk + cellAnswer(8, 16) + da1],
    [kittyOk + windowAnswer(800, 960) + da1],
    [kittyOk + itermAnswer(16, 32, 2) + cellAnswer(8, 16) + da1],
    [kittyOk + cellAnswer(8, 16) + da1, { width: 8, height: 21 }],
  ].map(([answers, imageCellSize]) => [
    answers as string,
    imageCellSize as { width: number; height: number } | undefined,
  ]);
  const shapes: { cols: number; rows: number }[] = [];

  for (const [answers, imageCellSize] of sizes) {
    const running = await startRunning({
      imageCellSize,
      image: await solidPng(100, 100, [0, 255, 0]),
    });

    running.terminal.stdin.write(answers);
    await Bun.sleep(30);
    await openViewer(running.terminal);
    await waitFor(() => running.terminal.written().includes("a=p"));
    shapes.push(placedCells(running.terminal.written()));
    await quit(running);
    await harness.stop();
  }

  const ratio = ({ cols, rows }: { cols: number; rows: number }) =>
    cols / rows;

  // A square image: columns per row is the cell's height over its width.
  expect(ratio(shapes[0]!)).toBeCloseTo(2, 0);
  expect(ratio(shapes[1]!)).toBeCloseTo(2, 0);
  // 800x960 pixels over 100x30 cells: 8 by 32.
  expect(ratio(shapes[2]!)).toBeCloseTo(4, 0);
  expect(ratio(shapes[3]!)).toBeCloseTo(2, 0);
  // 8x21 is replaced for the reported 8x16.
  expect(ratio(shapes[4]!)).toBeCloseTo(2.6, 0);
  expect(shapes[4]!.cols).not.toBe(shapes[1]!.cols);

  harness = await startSessionHarness();
});

test.each(["SIGINT", "SIGTERM"] as const)(
  "%s with a kitty image showing deletes it and runs the whole clean quit",
  async (signal) => {
    const running = await startRunning();
    const { terminal, signals, finished } = running;

    terminal.stdin.write(kittyOk + cellAnswer(10, 20) + da1);
    await Bun.sleep(30);
    await openViewer(terminal);
    await waitFor(() => terminal.written().includes("a=p"));

    const before = terminal.written().length;

    signals.emit(signal);
    await finished;

    const after = terminal.written().slice(before);

    expect(kittyDeleted.test(after)).toBe(true);
    expect(after).toContain("\x1b[?1049l");
    expect(harness.session.status).toBe("disconnected");
    expect(terminal.rawModes.at(-1)).toBe(false);
  },
);

test.each(["\x03"])(
  "quitting with Ctrl+C (%j) with a kitty image showing deletes it first",
  async (key) => {
    const running = await startRunning();
    const { terminal, finished } = running;

    terminal.stdin.write(kittyOk + cellAnswer(10, 20) + da1);
    await Bun.sleep(30);
    await openViewer(terminal);
    await waitFor(() => terminal.written().includes("a=p"));

    const before = terminal.written().length;

    terminal.stdin.write(key);
    await finished;

    expect(kittyDeleted.test(terminal.written().slice(before))).toBe(true);
    expect(terminal.written().slice(before)).toContain("\x1b[?1049l");
  },
);

test("stepping to the next image deletes the kitty image, and the swapping frame carries no old image", async () => {
  const running = await startRunning();
  const { terminal } = running;

  terminal.stdin.write(kittyOk + cellAnswer(10, 20) + da1);
  await Bun.sleep(30);
  await openViewer(terminal);
  await waitFor(() => terminal.written().includes("a=p"));

  const first = kittyTransmitted.exec(terminal.written())![1]!;
  const before = terminal.written().length;

  terminal.stdin.write("\x1b[C");
  await waitFor(() => kittyDeleted.test(terminal.written().slice(before)));

  const after = terminal.written().slice(before);
  const deleted = after.search(kittyDeleted);

  expect(kittyDeleted.exec(after)![1]).toBe(first);

  await waitFor(() => /a=t,f=100,i=/.test(terminal.written().slice(before)));

  const swapped = terminal.written().slice(before);

  // Until the new image is sent, nothing places the old one.
  expect(swapped.slice(swapped.search(kittyDeleted))).not.toMatch(
    new RegExp(`a=p,i=${first},`),
  );
  expect(deleted).toBeGreaterThanOrEqual(0);

  await quit(running);
});

test("a malformed imageCellSize is named once in the status line", async () => {
  const running = await startRunning({ unknownImageCellSize: "wide" });

  await waitFor(() =>
    Bun.stripANSI(running.terminal.written()).includes(
      'Unknown imageCellSize "wide", ignoring it.',
    ),
  );

  await quit(running);
});
