import type {
  ApiErrorBody,
  CollectionDetail,
  CollectionSummary,
  DatabaseSummary,
  ScalarQueryRequest,
  ScalarQueryResponse,
  SystemStatus,
  VectorQueryRequest,
  VectorQueryResponse
} from "@milvus-adminer/shared";

interface DataResponse<T> {
  data: T;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly requestId?: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers
    }
  });
  if (!response.ok) {
    let payload: ApiErrorBody | undefined;
    try {
      payload = (await response.json()) as ApiErrorBody;
    } catch {
      // 非 JSON 错误会使用 HTTP 状态文本。
    }
    throw new ApiError(
      payload?.error.message || `请求失败：HTTP ${response.status}`,
      payload?.error.code || "HTTP_ERROR",
      payload?.error.requestId,
      payload?.error.details
    );
  }
  return (await response.json()) as T;
}

const path = (value: string) => encodeURIComponent(value);

export const api = {
  status: () => request<SystemStatus>("/api/status"),
  databases: async () =>
    (await request<DataResponse<DatabaseSummary[]>>("/api/databases")).data,
  collections: async (database: string) =>
    (
      await request<DataResponse<CollectionSummary[]>>(
        `/api/databases/${path(database)}/collections`
      )
    ).data,
  collectionDetail: async (database: string, collection: string) =>
    (
      await request<DataResponse<CollectionDetail>>(
        `/api/databases/${path(database)}/collections/${path(collection)}`
      )
    ).data,
  scalarQuery: async (body: ScalarQueryRequest) =>
    (
      await request<DataResponse<ScalarQueryResponse>>("/api/queries/scalar", {
        method: "POST",
        body: JSON.stringify(body)
      })
    ).data,
  vectorQuery: async (body: VectorQueryRequest) =>
    (
      await request<DataResponse<VectorQueryResponse>>("/api/queries/vector", {
        method: "POST",
        body: JSON.stringify(body)
      })
    ).data
};
