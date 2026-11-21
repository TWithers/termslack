import { expect, test } from "bun:test";
import { imageCellSize } from "../src/config/config";

test("imageCellSize is off unless set", () => {
  expect(imageCellSize(undefined)).toEqual({});
});

test.each([
  ["8x21", { width: 8, height: 21 }],
  [" 10 X 20 ", { width: 10, height: 20 }],
  ["8×21", { width: 8, height: 21 }],
])("imageCellSize %j is that many pixels wide and high", (text, cell) => {
  expect(imageCellSize(text)).toEqual({ cell });
});

test.each(["8", "8x", "x21", "0x21", "8x0", "eight x21", "8x21x3", "-8x21", "8.5x21", 8, true, ""])(
  "a malformed imageCellSize (%j) counts as unset and comes back by its text",
  (value) => {
    expect(imageCellSize(value)).toEqual({ unknown: String(value) });
  },
);
