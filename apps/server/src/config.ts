import { z } from "zod";

const booleanFromEnv = z
  .enum(["true", "false", "1", "0"])
  .default("false")
  .transform((value) => value === "true" || value === "1");

const optionalString = z
  .string()
  .optional()
  .transform((value) => value?.trim() || undefined);

const envSchema = z.object({
  APP_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  APP_HOST: z.string().default("0.0.0.0"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  MILVUS_ADDRESS: z.string().trim().min(1).default("127.0.0.1:19530"),
  MILVUS_TOKEN: optionalString,
  MILVUS_USERNAME: optionalString,
  MILVUS_PASSWORD: optionalString,
  MILVUS_SSL: booleanFromEnv,
  MILVUS_TIMEOUT_MS: z.coerce.number().int().min(100).max(300_000).default(10_000),
  EMBEDDING_BASE_URL: z.string().url().optional(),
  EMBEDDING_API_KEY: optionalString,
  EMBEDDING_MODEL: optionalString,
  OPENAI_BASE_URL: z.string().url().optional(),
  OPENAI_API_KEY: optionalString,
  OPENAI_EMBEDDING_MODEL: optionalString,
  EMBEDDING_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(300_000)
    .default(30_000),
  RERANK_BASE_URL: z
    .string()
    .url()
    .default("http://192.168.0.170:8003/v1"),
  RERANK_API_KEY: optionalString,
  RERANK_MODEL: z
    .string()
    .trim()
    .min(1)
    .default("../chat_model/bge-reranker-v2-m3-Q8_0.gguf"),
  RERANK_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(300_000)
    .default(30_000),
  QUERY_MAX_LIMIT: z.coerce.number().int().min(1).max(16_384).default(1000),
  VECTOR_MAX_TOP_K: z.coerce.number().int().min(1).max(16_384).default(100),
  APP_PUBLIC_DIR: optionalString
});

export type AppConfig = {
  appPort: number;
  appHost: string;
  logLevel: z.infer<typeof envSchema>["LOG_LEVEL"];
  milvus: {
    address: string;
    token?: string;
    username?: string;
    password?: string;
    ssl: boolean;
    timeoutMs: number;
  };
  embedding: {
    baseUrl: string;
    apiKey?: string;
    model: string;
    timeoutMs: number;
  };
  rerank: {
    baseUrl: string;
    apiKey?: string;
    model: string;
    timeoutMs: number;
  };
  queryMaxLimit: number;
  vectorMaxTopK: number;
  publicDir?: string;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.parse(env);
  const embeddingBaseUrl =
    parsed.EMBEDDING_BASE_URL ??
    parsed.OPENAI_BASE_URL ??
    "http://127.0.0.1:8080/v1";
  const embeddingModel =
    parsed.EMBEDDING_MODEL ??
    parsed.OPENAI_EMBEDDING_MODEL ??
    "../models/bge-m3-Q8_0.gguf";
  return {
    appPort: parsed.APP_PORT,
    appHost: parsed.APP_HOST,
    logLevel: parsed.LOG_LEVEL,
    milvus: {
      address: parsed.MILVUS_ADDRESS,
      token: parsed.MILVUS_TOKEN,
      username: parsed.MILVUS_USERNAME,
      password: parsed.MILVUS_PASSWORD,
      ssl: parsed.MILVUS_SSL,
      timeoutMs: parsed.MILVUS_TIMEOUT_MS
    },
    embedding: {
      baseUrl: embeddingBaseUrl.replace(/\/+$/, ""),
      apiKey: parsed.EMBEDDING_API_KEY ?? parsed.OPENAI_API_KEY,
      model: embeddingModel,
      timeoutMs: parsed.EMBEDDING_TIMEOUT_MS
    },
    rerank: {
      baseUrl: parsed.RERANK_BASE_URL.replace(/\/+$/, ""),
      apiKey: parsed.RERANK_API_KEY,
      model: parsed.RERANK_MODEL,
      timeoutMs: parsed.RERANK_TIMEOUT_MS
    },
    queryMaxLimit: parsed.QUERY_MAX_LIMIT,
    vectorMaxTopK: parsed.VECTOR_MAX_TOP_K,
    publicDir: parsed.APP_PUBLIC_DIR
  };
}
