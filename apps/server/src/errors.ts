export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

export function mapUpstreamError(
  error: unknown,
  service: "Milvus" | "嵌入服务" | "重排服务"
): AppError {
  if (error instanceof AppError) {
    return error;
  }
  const message = errorMessage(error);
  const timeout = /timeout|deadline|aborted/i.test(message);
  return new AppError(
    timeout ? 504 : 502,
    timeout ? "UPSTREAM_TIMEOUT" : "UPSTREAM_ERROR",
    `${service}${timeout ? "请求超时" : "请求失败"}：${message}`
  );
}
