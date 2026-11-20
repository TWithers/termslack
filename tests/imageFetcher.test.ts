import { expect, test } from "bun:test";
import { tokenGoesTo } from "../src/slack/imageFetcher";

test("the token goes to Slack's hosts over https", () => {
  expect(tokenGoesTo(new URL("https://files.slack.com/files-pri/T1-F1/a.png"))).toBe(
    true,
  );
  expect(tokenGoesTo(new URL("http://files.slack.com/a.png"))).toBe(false);
  expect(tokenGoesTo(new URL("https://example.com/a.png"))).toBe(false);
});

test("the token never goes to a Web API path, on any host", () => {
  expect(
    tokenGoesTo(new URL("https://slack.com/api/chat.postMessage?text=hi")),
  ).toBe(false);
  expect(
    tokenGoesTo(
      new URL("http://127.0.0.1:9/api/chat.postMessage"),
      "http://127.0.0.1:9/api/",
    ),
  ).toBe(false);
  expect(
    tokenGoesTo(
      new URL("http://127.0.0.1:9/files/a"),
      "http://127.0.0.1:9/api/",
    ),
  ).toBe(true);
});
