import { afterEach, describe, expect, it, vi } from "vitest";
import { EmbeddingService } from "./embedding";

describe("EmbeddingService", () => {
  afterEach(() => vi.restoreAllMocks());

  it("按 OpenAI 兼容格式请求向量", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [{ index: 0, embedding: [0.1, 0.2, 0.3] }]
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    const service = new EmbeddingService({
      baseUrl: "http://embedding/v1",
      apiKey: "token",
      model: "bge-m3",
      timeoutMs: 1000
    });
    await expect(service.embed("测试")).resolves.toEqual([0.1, 0.2, 0.3]);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://embedding/v1/embeddings",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          authorization: "Bearer token"
        }),
        body: JSON.stringify({ model: "bge-m3", input: "测试" })
      })
    );
  });

  it("拒绝无效向量响应", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ data: [] }), { status: 200 })
    );
    const service = new EmbeddingService({
      baseUrl: "http://embedding/v1",
      model: "bge-m3",
      timeoutMs: 1000
    });
    await expect(service.embed("测试")).rejects.toMatchObject({
      code: "INVALID_EMBEDDING_RESPONSE"
    });
  });
});
