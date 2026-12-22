import { describe, expect, it } from "vitest";
import { clipText } from "./text";

describe("clipText", () => {
  it("leaves short text alone", () => expect(clipText("hello world", 50)).toBe("hello world"));
  it("cuts at a word boundary with an ellipsis", () => expect(clipText("Deposits just crossed a new all-time high today", 30)).toBe("Deposits just crossed a new…"));
  it("drops trailing punctuation before the ellipsis", () => expect(clipText("One, two, three, four, five", 15)).toBe("One, two, three…"));
});
