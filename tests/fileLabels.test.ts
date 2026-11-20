import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
} from "bun:test";
import chalk from "chalk";
import { theme } from "../src/ui/theme";
import { type AppHarness, keys, startAppHarness } from "./support/appHarness";
import { type FakeSlack, waitFor } from "./support/fakeSlack";
import { findPopup } from "./support/popup";
import { statusLine } from "./support/panes";

const reportPage = "https://example.slack.com/files/U222222222/F1/report.pdf";
const notesPage = "https://example.slack.com/files/U222222222/F2/notes.txt";
const outsideAddress = "https://docs.example.org/d/abc";

const report = {
  id: "F1",
  name: "report.pdf",
  title: "Quarterly report",
  mimetype: "application/pdf",
  size: 1024,
  permalink: reportPage,
  url_private: "https://files.slack.com/files-pri/T1-F1/report.pdf",
};
const notes = { id: "F2", name: "notes.txt", permalink: notesPage };
const outside = {
  id: "F3",
  name: "Budget sheet",
  is_external: true,
  external_type: "gdrive",
  permalink: "https://example.slack.com/files/U222222222/F3/budget",
  external_url: outsideAddress,
  url_private: outsideAddress,
};
const deleted = {
  id: "F4",
  name: "gone.txt",
  mode: "tombstone",
  permalink: "https://example.slack.com/files/U222222222/F4/gone.txt",
};
const hidden = {
  id: "F5",
  name: "old.txt",
  mode: "hidden_by_limit",
  permalink: "https://example.slack.com/files/U222222222/F5/old.txt",
};
const partial = {
  id: "F6",
  name: "partial.txt",
  file_access: "check_file_info",
  permalink: "https://example.slack.com/files/U222222222/F6/partial.txt",
};
const unsafe = {
  id: "F7",
  name: "unsafe.txt",
  permalink: "javascript:alert(1)",
};
const parentTs = "1600000000.000001";

const message = (ts: string, files: unknown[], extra = {}) => ({
  type: "message",
  user: "U222222222",
  text: "",
  files,
  ts,
  ...extra,
});

describe("file labels in the app", () => {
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

  const send = message("1600000010.000001", [report, notes]);

  async function start(
    messages: unknown[],
    prepare?: (slack: FakeSlack) => void,
    waitFor = "[report.pdf]",
  ) {
    app = await startAppHarness({
      columns: 160,
      rows: 30,
      openUrl: (url) => opened.push(url),
      prepare: (slack) => {
        slack.respond("conversations.history", () => ({
          ok: true,
          messages,
          has_more: false,
        }));
        slack.respond("conversations.replies", () => ({
          ok: true,
          messages: [
            message(parentTs, [], {
              text: "parent",
              thread_ts: parentTs,
              reply_count: 1,
            }),
            message("1600000020.000001", [notes], { thread_ts: parentTs }),
          ],
          has_more: false,
        }));
        prepare?.(slack);
      },
    });
    await app.waitForScreen("#general", 5000);
    await app.press(keys.enter);
    await app.waitForScreen(waitFor);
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

  const hoverCode = () => {
    const [red, green, blue] = [1, 3, 5].map((at) =>
      Number.parseInt(theme.buttonHoverBackground.slice(at, at + 2), 16),
    );

    return `\u001b[48;2;${red};${green};${blue}m`;
  };

  function hoveredText(row: number): string {
    const line = app!.coloredScreen()[row]!;
    const from = line.indexOf(hoverCode());

    if (from < 0) {
      return "";
    }

    const after = line.slice(from + hoverCode().length);
    const end = after.search(/\u001b\[(48;|49m)/);

    return Bun.stripANSI(end < 0 ? after : after.slice(0, end));
  }

  test("each file is its own label, with no [files: prefix", async () => {
    await start([send]);

    expect(app!.screen()).toContain("[report.pdf] [notes.txt]");
    expect(app!.screen()).not.toContain("[files:");
  });

  test("hovering a file label highlights it like a button", async () => {
    await start([send]);

    const { column, row } = whereIs("[notes.txt]");

    expect(hoveredText(row)).toBe("");
    await app!.hover(column + 2, row);
    expect(hoveredText(row)).toBe("[notes.txt]");
  });

  test("clicking a file label opens its Slack page", async () => {
    await start([send]);
    await click("[notes.txt]");

    expect(opened).toEqual([notesPage]);
  });

  test("clicking a label for a file stored outside Slack opens its own address", async () => {
    await start(
      [message("1600000010.000001", [outside])],
      undefined,
      "[Budget",
    );
    await click("[Budget");

    expect(opened).toEqual([outsideAddress]);
  });

  test("a deleted, hidden or partly described file's label opens nothing", async () => {
    await start(
      [message("1600000010.000001", [deleted, hidden, partial])],
      undefined,
      "[gone.txt]",
    );

    for (const label of ["[gone.txt]", "[old.txt]", "[partial.txt]"]) {
      await click(label);
    }

    expect(opened).toEqual([]);
  });

  test("an address that isn't a web or mail address is never opened", async () => {
    await start([message("1600000010.000001", [unsafe])], undefined, "[unsafe");
    await click("[unsafe");

    expect(opened).toEqual([]);
  });

  test("a click selects the message before opening the file", async () => {
    await start([send, message("1600000020.000001", [], { text: "later" })]);
    await click("[report.pdf]");
    await app!.press("y");

    expect(opened).toEqual([reportPage]);
    expect(statusLine(app!.screen(), 32, 96)).toContain(
      "That message has no text to copy.",
    );
  });

  test("file labels in the thread pane open the file too", async () => {
    await start(
      [
        message(parentTs, [], {
          text: "parent",
          thread_ts: parentTs,
          reply_count: 1,
        }),
      ],
      undefined,
      "1 reply",
    );
    await click("1 reply");
    await app!.waitForScreen("[notes.txt]");
    await click("[notes.txt]");

    expect(opened).toEqual([notesPage]);
  });

  test("file labels in the search results show and open nothing", async () => {
    await start([send], (slack) => {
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
              files: [report, notes],
              permalink: "https://example.slack.com/archives/C012AB3CD/p1",
            },
          ],
        },
      }));
    });
    await app!.press(keys.tab);
    await app!.press("/");
    for (const character of "proton") {
      await app!.press(character);
    }
    await app!.press(keys.enter);
    await waitFor(() =>
      findPopup(app!.screen(), "Search messages")
        ?.rows.join("\n")
        .includes("[notes.txt]"),
    );

    const rows = findPopup(app!.screen(), "Search messages")!.rows.join("\n");

    expect(rows).toContain("[report.pdf] [notes.txt]");
    expect(rows).not.toContain("[files:");

    await click("[notes.txt]");

    expect(opened).toEqual([]);
  });

  const general = "C012AB3CD";

  const liveEvent = (event: object) =>
    app!.sendEvents({
      type: "event_callback",
      event: {
        type: "message",
        channel: general,
        channel_type: "channel",
        ...event,
      },
    });

  test("a new message and an edit bring their files, and clicking opens the current one", async () => {
    await start([send]);
    await liveEvent({
      user: "U222222222",
      text: "fresh",
      ts: "1600000030.000001",
      files: [outside],
    });
    await app!.waitForScreen("[Budget");
    await click("[Budget");

    await liveEvent({
      subtype: "message_changed",
      message: {
        type: "message",
        user: "U222222222",
        text: "fresh",
        ts: "1600000030.000001",
        files: [notes],
        edited: { user: "U222222222" },
      },
    });
    await app!.waitForScreen("(edited)");
    await click("[notes.txt]");

    expect(opened).toEqual([outsideAddress, notesPage]);
  });
});
