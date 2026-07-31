import { describe, expect, it } from "vitest";
import { normalizeJson } from "./serialize";

describe("normalizeJson", () => {
  it("安全转换 bigint、typed array 和嵌套值", () => {
    expect(
      normalizeJson({
        id: 9_007_199_254_740_993n,
        bytes: new Uint8Array([1, 2]),
        nested: [null, Number.NaN]
      })
    ).toEqual({
      id: "9007199254740993",
      bytes: [1, 2],
      nested: [null, "NaN"]
    });
  });

  it("保留缺失值语义", () => {
    expect(normalizeJson(undefined)).toBeUndefined();
  });
});
