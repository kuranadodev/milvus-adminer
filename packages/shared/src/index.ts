export interface ServiceState {
  ok: boolean;
  message: string;
  version?: string;
  model?: string;
  latencyMs?: number;
}

export interface SystemStatus {
  milvus: ServiceState;
  embedding: ServiceState;
  rerank: ServiceState;
  checkedAt: string;
}

export interface DatabaseSummary {
  name: string;
  id?: string;
  createdAt?: string;
}

export interface CollectionSummary {
  name: string;
  id?: string;
  createdAt?: string;
  loadedPercentage?: number;
}

export interface FieldInfo {
  id?: string;
  name: string;
  description?: string;
  dataType: string;
  isPrimary: boolean;
  autoId: boolean;
  nullable: boolean;
  isPartitionKey: boolean;
  isClusteringKey: boolean;
  defaultValue?: unknown;
  dimension?: number;
  maxLength?: number;
  elementType?: string;
  params: Record<string, unknown>;
}

export interface IndexInfo {
  name: string;
  fieldName: string;
  indexType?: string;
  metricType?: string;
  state?: string;
  indexedRows?: string;
  totalRows?: string;
  pendingRows?: string;
  failureReason?: string;
  params: Record<string, unknown>;
}

export interface PartitionInfo {
  name: string;
  id?: string;
  createdAt?: string;
  loadedPercentage?: number;
}

export interface CollectionDetail {
  database: string;
  name: string;
  id?: string;
  description?: string;
  aliases: string[];
  createdAt?: string;
  consistencyLevel?: string;
  shardCount?: number;
  partitionCount: number;
  autoId: boolean;
  dynamicFieldEnabled: boolean;
  rowCount?: string;
  loadState?: string;
  loadProgress?: number;
  fields: FieldInfo[];
  indexes: IndexInfo[];
  partitions: PartitionInfo[];
  warnings: string[];
}

export interface ScalarQueryRequest {
  database: string;
  collection: string;
  filter: string;
  outputFields: string[];
  partitionNames: string[];
  limit: number;
  offset: number;
}

export interface ScalarQueryResponse {
  rows: Record<string, unknown>[];
  total: string;
  limit: number;
  offset: number;
  elapsedMs: number;
}

export interface VectorQueryRequest {
  database: string;
  collection: string;
  text: string;
  vectorField: string;
  filter: string;
  outputFields: string[];
  partitionNames: string[];
  limit: number;
  rerank?: {
    field: string;
    candidateLimit: number;
  };
}

export interface VectorSearchResult extends Record<string, unknown> {
  id?: string | number;
  score?: number;
  rerankScore?: number;
}

export interface RerankInfo {
  model: string;
  field: string;
  candidateCount: number;
  resultCount: number;
  elapsedMs: number;
}

export interface VectorQueryResponse {
  results: VectorSearchResult[];
  embeddingDimension: number;
  metricType: string;
  elapsedMs: number;
  rerank?: RerankInfo;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId: string;
  };
}
