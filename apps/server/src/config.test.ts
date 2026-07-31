import { describe, expect, it } from "vitest";
import { loadConfig } from "./config";

describe("loadConfig", () => {
  it("提供适合 Linux host 网络的默认配置", () => {
    const config = loadConfig({});
    expect(config.milvus.address).toBe("127.0.0.1:19530");
    expect(config.embedding.baseUrl).toBe(
      "http://127.0.0.1:8080/v1"
    );
    expect(config.rerank.baseUrl).toBe("http://192.168.0.170:8003/v1");
    expect(config.queryMaxLimit).toBe(1000);
  });

  it("兼容旧嵌入变量并规范化 URL", () => {
    const config = loadConfig({
      MILVUS_ADDRESS: "milvus:19530",
      MILVUS_TOKEN: "root:password",
      MILVUS_SSL: "true",
      OPENAI_BASE_URL: "http://embedding:8080/v1///",
      OPENAI_API_KEY: "secret",
      OPENAI_EMBEDDING_MODEL: "bge-m3",
      QUERY_MAX_LIMIT: "500"
    });
    expect(config.milvus.token).toBe("root:password");
    expect(config.milvus.ssl).toBe(true);
    expect(config.embedding.baseUrl).toBe("http://embedding:8080/v1");
    expect(config.embedding.apiKey).toBe("secret");
    expect(config.queryMaxLimit).toBe(500);
  });

  it("优先读取独立的嵌入和重排配置", () => {
    const config = loadConfig({
      EMBEDDING_BASE_URL: "http://embedding:8001/v1///",
      EMBEDDING_API_KEY: "embedding-secret",
      EMBEDDING_MODEL: "qwen-embedding",
      OPENAI_BASE_URL: "http://legacy:8080/v1",
      OPENAI_API_KEY: "legacy-secret",
      OPENAI_EMBEDDING_MODEL: "legacy-model",
      RERANK_BASE_URL: "http://rerank:8003/v1///",
      RERANK_API_KEY: "rerank-secret",
      RERANK_MODEL: "bge-reranker",
      RERANK_TIMEOUT_MS: "45000"
    });
    expect(config.embedding).toEqual({
      baseUrl: "http://embedding:8001/v1",
      apiKey: "embedding-secret",
      model: "qwen-embedding",
      timeoutMs: 30000
    });
    expect(config.rerank).toEqual({
      baseUrl: "http://rerank:8003/v1",
      apiKey: "rerank-secret",
      model: "bge-reranker",
      timeoutMs: 45000
    });
  });
});
