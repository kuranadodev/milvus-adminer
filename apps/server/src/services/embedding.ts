import type { ServiceState } from "@milvus-adminer/shared";
import type { AppConfig } from "../config.js";
import { AppError, errorMessage, mapUpstreamError } from "../errors.js";

interface EmbeddingPayload {
  data?: Array<{
    embedding?: number[];
    index?: number;
  }>;
}

export interface EmbeddingServiceContract {
  status(): Promise<ServiceState>;
  embed(text: string): Promise<number[]>;
  readonly model: string;
}

export class EmbeddingService implements EmbeddingServiceContract {
  public readonly model: string;

  constructor(private readonly config: AppConfig["embedding"]) {
    this.model = config.model;
  }

  private headers(): Record<string, string> {
    const headers: Record<string, string> = {
      "content-type": "application/json"
    };
    if (this.config.apiKey) {
      headers.authorization = `Bearer ${this.config.apiKey}`;
    }
    return headers;
  }

  async status(): Promise<ServiceState> {
    const startedAt = performance.now();
    try {
      const response = await fetch(`${this.config.baseUrl}/models`, {
        headers: this.headers(),
        signal: AbortSignal.timeout(Math.min(this.config.timeoutMs, 5000))
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return {
        ok: true,
        message: "嵌入服务连接正常",
        model: this.model,
        latencyMs: Math.round(performance.now() - startedAt)
      };
    } catch (error) {
      return {
        ok: false,
        message: errorMessage(error),
        model: this.model,
        latencyMs: Math.round(performance.now() - startedAt)
      };
    }
  }

  async embed(text: string): Promise<number[]> {
    try {
      const response = await fetch(`${this.config.baseUrl}/embeddings`, {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({
          model: this.config.model,
          input: text
        }),
        signal: AbortSignal.timeout(this.config.timeoutMs)
      });
      if (!response.ok) {
        const body = await response.text();
        throw new Error(`HTTP ${response.status}${body ? `：${body.slice(0, 500)}` : ""}`);
      }
      const payload = (await response.json()) as EmbeddingPayload;
      const embedding = payload.data?.[0]?.embedding;
      if (
        !Array.isArray(embedding) ||
        embedding.length === 0 ||
        embedding.some((value) => typeof value !== "number" || !Number.isFinite(value))
      ) {
        throw new AppError(
          502,
          "INVALID_EMBEDDING_RESPONSE",
          "嵌入服务返回了无效的向量数据"
        );
      }
      return embedding;
    } catch (error) {
      throw mapUpstreamError(error, "嵌入服务");
    }
  }
}
