import { describe, it, expect } from "vitest";
import { getShelfInfo, CORE_VERSION } from "./index.js";

describe("core", () => {
  it("reports shelf info", () => {
    const info = getShelfInfo();
    expect(info.name).toBe("scriptshelf");
    expect(info.version).toBe(CORE_VERSION);
  });
});
