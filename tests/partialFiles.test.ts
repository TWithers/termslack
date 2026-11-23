import { afterEach, describe, expect, test } from "bun:test";
import { type AppHarness, keys, startAppHarness } from "./support/appHarness";
import { type FakeSlack, waitFor } from "./support/fakeSlack";
import { solidPng } from "./support/images";
import { findPopup } from "./support/popup";

const page = (id: string, name: string) =>
  `https://example.slack.com/files/U222222222/${id}/${name}`;

const partial = (id: string) => ({ id, file_access: "check_file_info" });

const report = {
  id: "F1",
  name: "report.pdf",
  mimetype: "application/pdf",
  permalink: page("F1", "report.pdf"),
  url_private: "https://files.slack.com/files-pri/T1-F1/report.pdf",
};

const chart = (slack: FakeSlack) => ({
  id: "F2",
  name: "chart.png",
  mimetype: "image/png",
  size: 2048,
  permalink: page("F2", "chart.png"),
  url_private: slack.fileUrl("/files/F2/original"),
  thumb_360: slack.fileUrl("/files/F2/thumb_360"),
  thumb_360_w: 360,
  thumb_360_h: 360,
});

const message = (ts: string, files: unknown[]) => ({
  type: "message",
  user: "U222222222",
  text: "",
  files,
  ts,
});

describe("files Slack described only in part", () => {
  let app: AppHarness | undefined;
  const opened: string[] = [];

  afterEach(async () => {
    await app?.stop();
    app = undefined;
    opened.length = 0;
  });

  async function start(
    messages: unknown[],
    info: (slack: FakeSlack) => () => unknown,
    prepare?: (slack: FakeSlack) => Promise<void>,
    ready = "[file]",
  ): Promise<FakeSlack> {
    let fake: FakeSlack | undefined;

    app = await startAppHarness({
      columns: 100,
      rows: 30,
      openUrl: (url) => opened.push(url),
      prepare: async (slack) => {
        fake = slack;
        await prepare?.(slack);
        slack.respond("conversations.history", () => ({
          ok: true,
          messages,
          has_more: false,
        }));
        slack.respond("files.info", info(slack) as never);
      },
    });
    await app.waitForScreen("#general", 5000);
    await app.press(keys.enter);
    await app.waitForScreen(ready);

    return fake!;
  }

  const infoCalls = (slack: FakeSlack) =>
    slack.calls.filter((call) => call.method === "files.info");

  async function click(text: string) {
    const lines = app!.screen().split("\n");
    const row = lines.findIndex((line) => line.includes(text));

    await app!.click(lines[row]!.indexOf(text) + 1, row);
  }

  test("asks files.info once for a file shared by two messages, shows [file] without an action meanwhile, then the file's name opening its page", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const slack = await start(
      [
        message("1600000010.000001", [partial("F1")]),
        message("1600000020.000001", [partial("F1")]),
      ],
      () => async () => {
        await held;

        return { ok: true, file: report };
      },
    );

    await click("[file]");
    expect(opened).toEqual([]);

    release();
    await app!.waitForScreen("[report.pdf]");
    await click("[report.pdf]");

    expect(app!.screen()).not.toContain("[file]");
    expect(opened).toEqual([page("F1", "report.pdf")]);
    expect(infoCalls(slack).map((call) => call.params.file)).toEqual(["F1"]);
  });

  test("an image file's answer gives it a ▣ label that opens the viewer and loads the picture", async () => {
    await start(
      [message("1600000010.000001", [partial("F2")])],
      (slack) => () => ({ ok: true, file: chart(slack) }),
      async (slack) =>
        slack.serveFile("/files/F2/thumb_360", await solidPng(4, 4, [255, 0, 0])),
      "[▣",
    );
    await click("[▣\u00a0chart.png]");

    expect(findPopup(app!.screen(), "chart.png")).toBeDefined();
    expect(opened).toEqual([]);
    await waitFor(() => !app!.screen().includes("Loading…"));
    expect(app!.screen()).toContain("▀");
  });

  test("a failed files.info leaves the placeholder with no action and isn't asked again", async () => {
    const slack = await start(
      [message("1600000010.000001", [partial("F1")])],
      () => () => ({ ok: false, error: "file_not_found" }),
    );

    await waitFor(() => infoCalls(slack).length === 1);
    await app!.press(keys.down);
    await app!.press(keys.up);
    await click("[file]");
    await Bun.sleep(300);

    expect(app!.screen()).toContain("[file]");
    expect(opened).toEqual([]);
    expect(infoCalls(slack)).toHaveLength(1);
  });
});
