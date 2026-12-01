import { expect, test } from "bun:test";
import { createFramePainter } from "../src/ui/app/framePainter";
import { fakeTerminal } from "./support/fakeTerminal";

const endUpdate = "\x1b[?2026l";

function paintedWith(image: string) {
  const terminal = fakeTerminal();
  const painter = createFramePainter(terminal.stdout);

  painter.draw(() => image);

  const drawnAtOnce = terminal.written().length;

  return {
    painter,
    afterDraw: () => terminal.written().slice(drawnAtOnce),
  };
}

test("the image is written just before a write that is only the end of the synchronized update", () => {
  const { painter, afterDraw } = paintedWith("[IMAGE]");

  painter.stdout.write(endUpdate);

  expect(afterDraw()).toBe(`[IMAGE]${endUpdate}`);
});

test("the image goes just before the end marker at the end of a write that holds the frame too", () => {
  const { painter, afterDraw } = paintedWith("[IMAGE]");

  painter.stdout.write(`\x1b[?2026hframe text${endUpdate}`);

  expect(afterDraw()).toBe(`\x1b[?2026hframe text[IMAGE]${endUpdate}`);
});

test("the image goes before the end marker in the middle of a write too", () => {
  const { painter, afterDraw } = paintedWith("[IMAGE]");

  painter.stdout.write(`frame text${endUpdate}cursor`);

  expect(afterDraw()).toBe(`frame text[IMAGE]${endUpdate}cursor`);
});

test("a write without the end marker, or with nothing to draw, is passed on as it is", () => {
  const { painter, afterDraw } = paintedWith("[IMAGE]");

  painter.stdout.write("just text");
  painter.draw(undefined);
  painter.stdout.write(`frame${endUpdate}`);

  expect(afterDraw()).toBe(`just textframe${endUpdate}`);
});

test("bytes written are left as they are", () => {
  const { painter } = paintedWith("[IMAGE]");
  const received: unknown[] = [];

  painter.stdout.on("data", (chunk) => received.push(chunk));
  painter.stdout.write(Buffer.from(endUpdate));

  expect(received.map(String)).toEqual([endUpdate]);
});
