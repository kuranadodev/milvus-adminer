import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import helmet from "@fastify/helmet";
import fastifyStatic from "@fastify/static";
import Fastify, {
  type FastifyInstance,
  type FastifyServerOptions
} from "fastify";
import { z, ZodError } from "zod";
import type {
  ApiErrorBody,
  ScalarQueryRequest,
  VectorQueryRequest
} from "@milvus-adminer/shared";
import { loadConfig, type AppConfig } from "./config.js";
import { AppError } from "./errors.js";
import {
  EmbeddingService,
  type EmbeddingServiceContract
} from "./services/embedding.js";
import type { MilvusServiceContract } from "./services/milvus.js";
import {
  RerankService,
  type RerankServiceContract
} from "./services/rerank.js";

const identifier = z.string().trim().min(1).max(255);
const stringArray = z.array(z.string().trim().min(1).max(255)).max(256).default([]);

function scalarSchema(config: AppConfig) {
  return z
    .object({
      database: identifier,
      collection: identifier,
      filter: z.string().max(8192).default(""),
      outputFields: stringArray,
      partitionNames: stringArray,
      limit: z.number().int().min(1).max(config.queryMaxLimit).default(50),
      offset: z.number().int().min(0).max(16_383).default(0)
    })
    .superRefine((value, context) => {
      if (value.limit + value.offset > 16_384) {
        context.addIssue({
          code: "custom",
          path: ["offset"],
          message: "offset + limit 不能超过 16384"
        });
      }
    });
}

function vectorSchema(config: AppConfig) {
  return z
    .object({
      database: identifier,
      collection: identifier,
      text: z.string().trim().min(1).max(16_384),
      vectorField: identifier,
      filter: z.string().max(8192).default(""),
      outputFields: stringArray,
      partitionNames: stringArray,
      limit: z.number().int().min(1).max(config.vectorMaxTopK).default(10),
      rerank: z
        .object({
          field: identifier,
          candidateLimit: z
            .number()
            .int()
            .min(1)
            .max(config.vectorMaxTopK)
        })
        .optional()
    })
    .superRefine((value, context) => {
      if (value.rerank && value.rerank.candidateLimit < value.limit) {
        context.addIssue({
          code: "custom",
          path: ["rerank", "candidateLimit"],
          message: "候选数不能小于最终 Top K"
        });
      }
    });
}

interface BuildAppOptions {
  config?: AppConfig;
  milvus?: MilvusServiceContract;
  embedding?: EmbeddingServiceContract;
  rerank?: RerankServiceContract;
  logger?: FastifyServerOptions["logger"];
}

export async function buildApp(
  options: BuildAppOptions = {}
): Promise<FastifyInstance> {
  const config = options.config ?? loadConfig();
  const milvus =
    options.milvus ??
    new (await import("./services/milvus.js")).MilvusService(config.milvus);
  const embedding =
    options.embedding ?? new EmbeddingService(config.embedding);
  const rerank = options.rerank ?? new RerankService(config.rerank);
  const app = Fastify({
    logger: options.logger ?? {
      level: config.logLevel,
      redact: {
        paths: [
          "req.headers.authorization",
          "OPENAI_API_KEY",
          "EMBEDDING_API_KEY",
          "RERANK_API_KEY",
          "MILVUS_TOKEN",
          "*.apiKey",
          "*.token",
          "*.password"
        ],
        censor: "[REDACTED]"
      }
    },
    bodyLimit: 256 * 1024,
    requestTimeout: Math.max(
      config.milvus.timeoutMs,
      config.embedding.timeoutMs,
      config.rerank.timeoutMs
    ) + 5000
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'", "data:"],
        upgradeInsecureRequests: null
      }
    }
  });

  app.get("/api/health/live", async () => ({
    ok: true,
    timestamp: new Date().toISOString()
  }));

  app.get("/api/status", async () => {
    const [milvusState, embeddingState, rerankState] = await Promise.all([
      milvus.status(),
      embedding.status(),
      rerank.status()
    ]);
    return {
      milvus: milvusState,
      embedding: embeddingState,
      rerank: rerankState,
      checkedAt: new Date().toISOString()
    };
  });

  app.get("/api/databases", async () => ({
    data: await milvus.listDatabases()
  }));

  app.get<{ Params: { database: string } }>(
    "/api/databases/:database/collections",
    async (request) => {
      const database = identifier.parse(request.params.database);
      return { data: await milvus.listCollections(database) };
    }
  );

  app.get<{ Params: { database: string; collection: string } }>(
    "/api/databases/:database/collections/:collection",
    async (request) => {
      const database = identifier.parse(request.params.database);
      const collection = identifier.parse(request.params.collection);
      return {
        data: await milvus.getCollectionDetail(database, collection)
      };
    }
  );

  app.post<{ Body: ScalarQueryRequest }>(
    "/api/queries/scalar",
    async (request) => ({
      data: await milvus.scalarQuery(scalarSchema(config).parse(request.body))
    })
  );

  app.post<{ Body: VectorQueryRequest }>(
    "/api/queries/vector",
    async (request) => {
      const startedAt = performance.now();
      const body = vectorSchema(config).parse(request.body);
      const vector = await embedding.embed(body.text);
      if (!body.rerank) {
        const data = await milvus.vectorQuery(body, vector);
        return {
          data: {
            ...data,
            elapsedMs: Math.round(performance.now() - startedAt)
          }
        };
      }

      const detail = await milvus.getCollectionDetail(
        body.database,
        body.collection
      );
      const rerankField = detail.fields.find(
        (field) => field.name === body.rerank!.field
      );
      if (!rerankField) {
        throw new AppError(
          404,
          "RERANK_FIELD_NOT_FOUND",
          "指定的重排文本字段不存在"
        );
      }
      if (rerankField.dataType !== "VARCHAR") {
        throw new AppError(
          422,
          "UNSUPPORTED_RERANK_FIELD_TYPE",
          `重排文本字段必须是 VARCHAR，当前字段类型为 ${rerankField.dataType}`
        );
      }

      const outputFields = body.outputFields.includes(body.rerank.field)
        ? body.outputFields
        : [...body.outputFields, body.rerank.field];
      const retrieval = await milvus.vectorQuery(
        {
          ...body,
          outputFields,
          limit: body.rerank.candidateLimit
        },
        vector
      );
      const rerankStartedAt = performance.now();
      const ranked =
        retrieval.results.length === 0
          ? []
          : await rerank.rerank(
              body.text,
              retrieval.results.map((row) => {
                const value = row[body.rerank!.field];
                return value === null || value === undefined
                  ? ""
                  : String(value);
              }),
              body.limit
            );
      const rerankElapsedMs =
        retrieval.results.length === 0
          ? 0
          : Math.round(performance.now() - rerankStartedAt);
      const removeInjectedField = !body.outputFields.includes(
        body.rerank.field
      );
      const results = ranked.slice(0, body.limit).map((result) => {
        const row: Record<string, unknown> = {
          ...retrieval.results[result.index],
          rerankScore: result.score
        };
        if (removeInjectedField) {
          delete row[body.rerank!.field];
        }
        return row;
      });

      return {
        data: {
          ...retrieval,
          results,
          elapsedMs: Math.round(performance.now() - startedAt),
          rerank: {
            model: rerank.model,
            field: body.rerank.field,
            candidateCount: retrieval.results.length,
            resultCount: results.length,
            elapsedMs: rerankElapsedMs
          }
        }
      };
    }
  );

  app.setErrorHandler((error, request, reply) => {
    const mapped =
      error instanceof ZodError
        ? new AppError(400, "VALIDATION_ERROR", "请求参数不合法", error.issues)
        : error instanceof AppError
          ? error
          : new AppError(500, "INTERNAL_ERROR", "服务器内部错误");

    if (mapped.statusCode >= 500) {
      request.log.error({ err: error }, mapped.message);
    } else {
      request.log.info({ err: error }, mapped.message);
    }

    const payload: ApiErrorBody = {
      error: {
        code: mapped.code,
        message: mapped.message,
        details: mapped.details,
        requestId: request.id
      }
    };
    return reply.status(mapped.statusCode).send(payload);
  });

  const defaultPublicDir = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../public"
  );
  const publicDir = config.publicDir
    ? resolve(config.publicDir)
    : defaultPublicDir;
  const hasFrontend = existsSync(resolve(publicDir, "index.html"));

  if (hasFrontend) {
    await app.register(fastifyStatic, {
      root: publicDir,
      prefix: "/",
      wildcard: false,
      cacheControl: false,
      setHeaders(response, filePath) {
        response.header(
          "cache-control",
          filePath.endsWith("index.html")
            ? "no-cache"
            : "public, max-age=31536000, immutable"
        );
      }
    });
  }

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith("/api/") || !hasFrontend) {
      throw new AppError(404, "NOT_FOUND", "请求的资源不存在");
    }
    return reply.header("cache-control", "no-cache").sendFile("index.html");
  });

  return app;
}
