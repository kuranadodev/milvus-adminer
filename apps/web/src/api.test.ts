import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";

describe("API client", () => {
  afterEach(() => vi.restoreAllMocks());

  it("编码数据库和集合名称", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ data: { name: "集合 A" } }), {
        status: 200
      })
    );
    await api.collectionDetail("db one", "集合 A");
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "/api/databases/db%20one/collections/%E9%9B%86%E5%90%88%20A"
    );
  });

  it("保留服务端错误代码和请求 ID", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "EMBEDDING_DIMENSION_MISMATCH",
            message: "维度不匹配",
            requestId: "req-1"
          }
        }),
        { status: 422, headers: { "content-type": "application/json" } }
      )
    );
    await expect(api.databases()).rejects.toEqual(
      expect.objectContaining({
        code: "EMBEDDING_DIMENSION_MISMATCH",
        requestId: "req-1"
      })
    );
  });
});
