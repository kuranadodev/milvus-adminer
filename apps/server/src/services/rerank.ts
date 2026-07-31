import type { ServiceState } from "@milvus-adminer/shared";
import type { AppConfig } from "../config.js";
import { AppError, errorMessage, mapUpstreamError } from "../errors.js";

interface RerankPayload {
  results?: Array<{
    index?: number;
    relevance_score?: number;
  }>;
}

export interface RerankResult {
  index: number;
  score: number;
}

export interface RerankServiceContract {
  status(): Promise<ServiceState>;
  rerank(
    query: string,
    documents: string[],
    topN: number
  ): Promise<RerankResult[]>;
  readonly model: string;
}

export function sigmoid(value: number): number {
  if (value >= 0) {
    return 1 / (1 + Math.exp(-value));
  }
  const exponential = Math.exp(value);
  return exponential / (1 + exponential);
}

export class RerankService implements RerankServiceContract {
  public readonly model: string;

  constructor(private readonly config: AppConfig["rerank"]) {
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
        message: "重排服务连接正常",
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

  async rerank(
    query: string,
    documents: string[],
    topN: number
  ): Promise<RerankResult[]> {
    try {
      const response = await fetch(`${this.config.baseUrl}/rerank`, {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({
          model: this.config.model,
          query,
          documents,
          top_n: topN
        }),
        signal: AbortSignal.timeout(this.config.timeoutMs)
      });
      if (!response.ok) {
        const body = await response.text();
        throw new Error(
          `HTTP ${response.status}${body ? `：${body.slice(0, 500)}` : ""}`
        );
      }
      const payload = (await response.json()) as RerankPayload;
      if (!Array.isArray(payload.results)) {
        throw new AppError(
          502,
          "INVALID_RERANK_RESPONSE",
          "重排服务返回了无效的结果"
        );
      }
      const seen = new Set<number>();
      return payload.results.map((result) => {
        const index = result.index;
        const rawScore = result.relevance_score;
        if (
          !Number.isInteger(index) ||
          index === undefined ||
          index < 0 ||
          index >= documents.length ||
          seen.has(index) ||
          typeof rawScore !== "number" ||
          !Number.isFinite(rawScore)
        ) {
          throw new AppError(
            502,
            "INVALID_RERANK_RESPONSE",
            "重排服务返回了非法、重复或越界的结果"
          );
        }
        seen.add(index);
        return { index, score: sigmoid(rawScore) };
      });
    } catch (error) {
      throw mapUpstreamError(error, "重排服务");
    }
  }
}
