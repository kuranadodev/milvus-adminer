import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type {
  CollectionDetail,
  ScalarQueryRequest,
  VectorQueryRequest
} from "@milvus-adminer/shared";
import { buildApp } from "./app";
import { loadConfig } from "./config";
import type { EmbeddingServiceContract } from "./services/embedding";
import type { MilvusServiceContract } from "./services/milvus";
import type { RerankServiceContract } from "./services/rerank";

const detail: CollectionDetail = {
  database: "default",
  name: "documents",
  aliases: [],
  partitionCount: 1,
  autoId: false,
  dynamicFieldEnabled: false,
  rowCount: "2",
  loadState: "已加载",
  loadProgress: 100,
  fields: [
    {
      name: "id",
      dataType: "INT64",
      isPrimary: true,
      autoId: false,
      nullable: false,
      isPartitionKey: false,
      isClusteringKey: false,
      params: {}
    },
    {
      name: "text",
      dataType: "VARCHAR",
      isPrimary: false,
      autoId: false,
      nullable: true,
      isPartitionKey: false,
      isClusteringKey: false,
      maxLength: 512,
      params: { max_length: 512 }
    },
    {
      name: "vector",
      dataType: "FLOAT_VECTOR",
      isPrimary: false,
      autoId: false,
      nullable: false,
      isPartitionKey: false,
      isClusteringKey: false,
      dimension: 3,
      params: { dim: 3 }
    }
  ],
  indexes: [],
  partitions: [],
  warnings: []
};

const milvus: MilvusServiceContract = {
  status: async () => ({ ok: true, message: "ok", version: "2.6.21" }),
  listDatabases: async () => [{ name: "default" }],
  listCollections: async () => [{ name: "documents" }],
  getCollectionDetail: async () => detail,
  scalarQuery: async (request: ScalarQueryRequest) => ({
    rows: [{ id: "9007199254740993" }],
    total: "1",
    limit: request.limit,
    offset: request.offset,
    elapsedMs: 1
  }),
  vectorQuery: async (request: VectorQueryRequest, vector: number[]) => ({
    results: [{ id: "1", score: 0.99, text: request.text }],
    embeddingDimension: vector.length,
    metricType: "COSINE",
    elapsedMs: 2
  })
};

const embedding: EmbeddingServiceContract = {
  model: "bge-m3",
  status: async () => ({ ok: true, message: "ok", model: "bge-m3" }),
  embed: async () => [0.1, 0.2, 0.3]
};

const rerank: RerankServiceContract = {
  model: "bge-reranker",
  status: async () => ({ ok: true, message: "ok", model: "bge-reranker" }),
  rerank: async (_query, documents, topN) =>
    documents
      .map((_document, index) => ({ index, score: 0.9 - index * 0.1 }))
      .slice(0, topN)
};

const apps: Awaited<ReturnType<typeof buildApp>>[] = [];
const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true }))
  );
});

async function makeApp() {
  const app = await buildApp({
    config: loadConfig({ LOG_LEVEL: "silent" }),
    milvus,
    embedding,
    rerank,
    logger: false
  });
  apps.push(app);
  return app;
}

describe("API", () => {
  it("返回状态和数据库列表", async () => {
    const app = await makeApp();
    const status = await app.inject({ method: "GET", url: "/api/status" });
    expect(status.statusCode).toBe(200);
    expect(status.json().milvus.version).toBe("2.6.21");
    expect(status.json().rerank.model).toBe("bge-reranker");

    const databases = await app.inject({
      method: "GET",
      url: "/api/databases"
    });
    expect(databases.json()).toEqual({ data: [{ name: "default" }] });
  });

  it("执行标量和向量查询", async () => {
    const app = await makeApp();
    const scalar = await app.inject({
      method: "POST",
      url: "/api/queries/scalar",
      payload: {
        database: "default",
        collection: "documents",
        filter: "id > 0",
        outputFields: ["id"],
        partitionNames: [],
        limit: 50,
        offset: 0
      }
    });
    expect(scalar.statusCode).toBe(200);
    expect(scalar.json().data.rows[0].id).toBe("9007199254740993");

    const vector = await app.inject({
      method: "POST",
      url: "/api/queries/vector",
      payload: {
        database: "default",
        collection: "documents",
        text: "hello",
        vectorField: "vector",
        filter: "",
        outputFields: ["id"],
        partitionNames: [],
        limit: 10
      }
    });
    expect(vector.statusCode).toBe(200);
    expect(vector.json().data.embeddingDimension).toBe(3);
  });

  it("使用候选数召回并执行可选重排", async () => {
    const requestedLimits: number[] = [];
    const app = await buildApp({
      config: loadConfig({ LOG_LEVEL: "silent" }),
      milvus: {
        ...milvus,
        vectorQuery: async (request, vector) => {
          requestedLimits.push(request.limit);
          return {
            results: [
              { id: "1", score: 0.95, text: "文档一" },
              { id: "2", score: 0.85, text: "文档二" },
              { id: "3", score: 0.75, text: "文档三" }
            ],
            embeddingDimension: vector.length,
            metricType: "COSINE",
            elapsedMs: 1
          };
        }
      },
      embedding,
      rerank: {
        ...rerank,
        rerank: async (_query, documents, topN) => {
          expect(documents).toEqual(["文档一", "文档二", "文档三"]);
          expect(topN).toBe(2);
          return [
            { index: 1, score: 0.88 },
            { index: 0, score: 0.77 }
          ];
        }
      },
      logger: false
    });
    apps.push(app);
    const response = await app.inject({
      method: "POST",
      url: "/api/queries/vector",
      payload: {
        database: "default",
        collection: "documents",
        text: "hello",
        vectorField: "vector",
        filter: "",
        outputFields: ["id"],
        partitionNames: [],
        limit: 2,
        rerank: {
          field: "text",
          candidateLimit: 3
        }
      }
    });
    expect(response.statusCode).toBe(200);
    expect(requestedLimits).toEqual([3]);
    expect(response.json().data.results).toEqual([
      { id: "2", score: 0.85, rerankScore: 0.88 },
      { id: "1", score: 0.95, rerankScore: 0.77 }
    ]);
    expect(response.json().data.rerank).toEqual(
      expect.objectContaining({
        model: "bge-reranker",
        field: "text",
        candidateCount: 3,
        resultCount: 2
      })
    );
  });

  it("校验重排候选数和文本字段类型", async () => {
    const app = await makeApp();
    const basePayload = {
      database: "default",
      collection: "documents",
      text: "hello",
      vectorField: "vector",
      filter: "",
      outputFields: ["id"],
      partitionNames: [],
      limit: 2
    };
    const candidateResponse = await app.inject({
      method: "POST",
      url: "/api/queries/vector",
      payload: {
        ...basePayload,
        rerank: { field: "text", candidateLimit: 1 }
      }
    });
    expect(candidateResponse.statusCode).toBe(400);
    expect(candidateResponse.json().error.code).toBe("VALIDATION_ERROR");

    const fieldResponse = await app.inject({
      method: "POST",
      url: "/api/queries/vector",
      payload: {
        ...basePayload,
        rerank: { field: "id", candidateLimit: 3 }
      }
    });
    expect(fieldResponse.statusCode).toBe(422);
    expect(fieldResponse.json().error.code).toBe(
      "UNSUPPORTED_RERANK_FIELD_TYPE"
    );
  });

  it("拒绝超过 Milvus offset 窗口的分页", async () => {
    const app = await makeApp();
    const response = await app.inject({
      method: "POST",
      url: "/api/queries/scalar",
      payload: {
        database: "default",
        collection: "documents",
        filter: "",
        outputFields: [],
        partitionNames: [],
        limit: 1000,
        offset: 16_000
      }
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("注册静态前端后仍使用统一错误结构", async () => {
    const publicDir = await mkdtemp(join(tmpdir(), "milvus-adminer-public-"));
    temporaryDirectories.push(publicDir);
    await writeFile(join(publicDir, "index.html"), "<!doctype html>");
    const app = await buildApp({
      config: loadConfig({
        LOG_LEVEL: "silent",
        APP_PUBLIC_DIR: publicDir
      }),
      milvus,
      embedding,
      rerank,
      logger: false
    });
    apps.push(app);
    const page = await app.inject({
      method: "GET",
      url: "/"
    });
    const contentSecurityPolicy = page.headers["content-security-policy"];
    expect(page.statusCode).toBe(200);
    expect(contentSecurityPolicy).toContain("default-src 'self'");
    expect(contentSecurityPolicy).toContain("script-src 'self'");
    expect(contentSecurityPolicy).not.toContain(
      "upgrade-insecure-requests"
    );

    const response = await app.inject({
      method: "POST",
      url: "/api/queries/vector",
      payload: {}
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: expect.objectContaining({
        code: "VALIDATION_ERROR",
        message: "请求参数不合法"
      })
    });
  });
});
