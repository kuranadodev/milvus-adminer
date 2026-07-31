import { afterEach, describe, expect, it, vi } from "vitest";
import { RerankService, sigmoid } from "./rerank";

describe("sigmoid", () => {
  it("稳定地转换正负分数", () => {
    expect(sigmoid(0)).toBe(0.5);
    expect(sigmoid(5.0405192375183105)).toBeCloseTo(0.993571, 5);
    expect(sigmoid(-7.707869052886963)).toBeCloseTo(0.000449, 5);
    expect(sigmoid(1000)).toBe(1);
    expect(sigmoid(-1000)).toBe(0);
  });
});

describe("RerankService", () => {
  afterEach(() => vi.restoreAllMocks());

  it("按兼容格式请求并返回 Sigmoid 分数", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [
            { index: 1, relevance_score: 2 },
            { index: 0, relevance_score: -2 }
          ]
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    const service = new RerankService({
      baseUrl: "http://rerank/v1",
      apiKey: "token",
      model: "bge-reranker",
      timeoutMs: 1000
    });
    const result = await service.rerank("查询", ["文档一", "文档二"], 2);
    expect(result).toEqual([
      { index: 1, score: sigmoid(2) },
      { index: 0, score: sigmoid(-2) }
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://rerank/v1/rerank",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          authorization: "Bearer token"
        }),
        body: JSON.stringify({
          model: "bge-reranker",
          query: "查询",
          documents: ["文档一", "文档二"],
          top_n: 2
        })
      })
    );
  });

  it.each([
    [{ index: 2, relevance_score: 1 }],
    [
      { index: 0, relevance_score: 1 },
      { index: 0, relevance_score: 0 }
    ],
    [{ index: 0, relevance_score: Number.NaN }]
  ])("拒绝非法结果 %#", async (results) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ results }), { status: 200 })
    );
    const service = new RerankService({
      baseUrl: "http://rerank/v1",
      model: "bge-reranker",
      timeoutMs: 1000
    });
    await expect(
      service.rerank("查询", ["文档一", "文档二"], 2)
    ).rejects.toMatchObject({ code: "INVALID_RERANK_RESPONSE" });
  });
});
