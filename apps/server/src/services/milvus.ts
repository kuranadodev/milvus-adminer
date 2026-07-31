import {
  DataType,
  MilvusClient
} from "@zilliz/milvus2-sdk-node";
import type {
  CollectionDetail,
  CollectionSummary,
  DatabaseSummary,
  FieldInfo,
  IndexInfo,
  PartitionInfo,
  ScalarQueryRequest,
  ScalarQueryResponse,
  ServiceState,
  VectorQueryRequest,
  VectorQueryResponse
} from "@milvus-adminer/shared";
import type { AppConfig } from "../config.js";
import { AppError, errorMessage, mapUpstreamError } from "../errors.js";
import { asRecord, normalizeJson } from "../serialize.js";

type UnknownRecord = Record<string, any>;

export interface MilvusServiceContract {
  status(): Promise<ServiceState>;
  listDatabases(): Promise<DatabaseSummary[]>;
  listCollections(database: string): Promise<CollectionSummary[]>;
  getCollectionDetail(database: string, collection: string): Promise<CollectionDetail>;
  scalarQuery(request: ScalarQueryRequest): Promise<ScalarQueryResponse>;
  vectorQuery(
    request: VectorQueryRequest,
    embedding: number[]
  ): Promise<VectorQueryResponse>;
}

function isSuccessCode(code: unknown): boolean {
  return (
    code === undefined ||
    code === null ||
    code === 0 ||
    code === "0" ||
    code === "Success" ||
    code === "SUCCESS"
  );
}

function assertMilvusResponse(response: UnknownRecord, action: string): void {
  const status = response?.status ?? response;
  const code = status?.code ?? status?.error_code;
  if (!isSuccessCode(code)) {
    throw new AppError(
      502,
      "MILVUS_ERROR",
      `Milvus ${action}失败：${status?.reason || status?.message || String(code)}`
    );
  }
}

function toIso(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0 && numeric < 20_000_000_000_000) {
    const date = new Date(numeric);
    if (!Number.isNaN(date.valueOf())) {
      return date.toISOString();
    }
  }
  try {
    const integer = BigInt(String(value));
    const candidates = [
      Number(integer / 1_000_000n),
      Number(integer >> 18n)
    ];
    const plausible = candidates.find(
      (candidate) =>
        candidate >= Date.UTC(2000, 0, 1) &&
        candidate <= Date.UTC(2100, 0, 1)
    );
    if (plausible !== undefined) {
      return new Date(plausible).toISOString();
    }
  } catch {
    // 非整数时间戳保留原值。
  }
  return String(value);
}

function keyValuePairs(value: unknown): Record<string, unknown> {
  if (Array.isArray(value)) {
    return Object.fromEntries(
      value
        .filter((item) => item && typeof item === "object" && "key" in item)
        .map((item) => [String(item.key), normalizeJson(item.value)])
    );
  }
  if (value && typeof value === "object") {
    return asRecord(value);
  }
  return {};
}

function normalizeDataType(value: unknown): string {
  let text: string;
  if (typeof value === "number") {
    text = String((DataType as unknown as Record<number, string>)[value] ?? value);
  } else {
    text = String(value ?? "UNKNOWN");
  }
  return text
    .replace(/^DataType\./, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[\s.-]+/g, "_")
    .toUpperCase()
    .replace("VAR_CHAR", "VARCHAR")
    .replace("B_FLOAT16", "BFLOAT16");
}

function normalizeField(field: UnknownRecord): FieldInfo {
  const params = {
    ...keyValuePairs(field.type_params),
    ...keyValuePairs(field.params)
  };
  const dimension = Number(params.dim ?? field.dim);
  const maxLength = Number(params.max_length ?? field.max_length);
  return {
    id: field.fieldID !== undefined ? String(field.fieldID) : undefined,
    name: String(field.name ?? field.field_name ?? ""),
    description: field.description || undefined,
    dataType: normalizeDataType(field.data_type ?? field.type),
    isPrimary: Boolean(field.is_primary_key ?? field.is_primary),
    autoId: Boolean(field.autoID ?? field.auto_id),
    nullable: Boolean(field.nullable ?? field.is_nullable),
    isPartitionKey: Boolean(field.is_partition_key),
    isClusteringKey: Boolean(field.is_clustering_key),
    defaultValue: normalizeJson(field.default_value),
    dimension: Number.isFinite(dimension) && dimension > 0 ? dimension : undefined,
    maxLength: Number.isFinite(maxLength) && maxLength > 0 ? maxLength : undefined,
    elementType:
      field.element_type !== undefined
        ? normalizeDataType(field.element_type)
        : undefined,
    params
  };
}

function normalizeIndex(index: UnknownRecord): IndexInfo {
  const params = keyValuePairs(index.params);
  const nestedParams =
    typeof params.params === "string"
      ? (() => {
          try {
            return JSON.parse(params.params);
          } catch {
            return params.params;
          }
        })()
      : params.params;
  return {
    name: String(index.index_name ?? index.name ?? ""),
    fieldName: String(index.field_name ?? ""),
    indexType: String(index.index_type ?? params.index_type ?? "") || undefined,
    metricType: String(index.metric_type ?? params.metric_type ?? "") || undefined,
    state: String(index.state ?? "") || undefined,
    indexedRows:
      index.indexed_rows !== undefined ? String(index.indexed_rows) : undefined,
    totalRows: index.total_rows !== undefined ? String(index.total_rows) : undefined,
    pendingRows:
      index.pending_index_rows !== undefined
        ? String(index.pending_index_rows)
        : undefined,
    failureReason: index.index_state_fail_reason || undefined,
    params: {
      ...params,
      ...(nestedParams && typeof nestedParams === "object" ? nestedParams : {})
    }
  };
}

function normalizeLoadState(response: UnknownRecord): {
  state?: string;
  progress?: number;
} {
  const rawState = response.state ?? response.load_state ?? response.data?.state;
  const states: Record<number, string> = {
    0: "不存在",
    1: "未加载",
    2: "加载中",
    3: "已加载"
  };
  const state =
    typeof rawState === "number"
      ? states[rawState] ?? String(rawState)
      : rawState
        ? String(rawState)
            .replace("LoadState", "")
            .replace("NotExist", "不存在")
            .replace("NotLoad", "未加载")
            .replace("Loading", "加载中")
            .replace("Loaded", "已加载")
        : undefined;
  const rawProgress =
    response.progress ??
    response.loading_progress ??
    response.data?.progress ??
    response.data?.loading_progress;
  const progress = Number(rawProgress);
  return {
    state,
    progress: Number.isFinite(progress) ? progress : state === "已加载" ? 100 : undefined
  };
}

function normalizeCount(response: UnknownRecord): string {
  const value =
    response.data?.["count(*)"] ??
    response.data?.count ??
    response.data ??
    response.count ??
    response.results?.[0]?.["count(*)"];
  if (Array.isArray(value)) {
    return String(value[0]?.["count(*)"] ?? value[0]?.count ?? 0);
  }
  if (value && typeof value === "object") {
    return String(value["count(*)"] ?? value.count ?? 0);
  }
  return String(value ?? 0);
}

export class MilvusService implements MilvusServiceContract {
  private readonly client: MilvusClient;

  constructor(private readonly config: AppConfig["milvus"], client?: MilvusClient) {
    this.client =
      client ??
      new MilvusClient({
        address: config.address,
        token: config.token,
        username: config.username,
        password: config.password,
        ssl: config.ssl,
        timeout: config.timeoutMs
      });
  }

  async status(): Promise<ServiceState> {
    const startedAt = performance.now();
    try {
      const health = (await (this.client.checkHealth as any)({
        timeout: this.config.timeoutMs
      })) as UnknownRecord;
      assertMilvusResponse(health, "健康检查");
      if (health.isHealthy === false || health.is_healthy === false) {
        throw new Error("Milvus 返回不健康状态");
      }
      let version: string | undefined;
      try {
        const result = (await (this.client.getVersion as any)({
          timeout: this.config.timeoutMs
        })) as UnknownRecord;
        assertMilvusResponse(result, "获取版本");
        version = String(result.version ?? result.data ?? "") || undefined;
      } catch {
        // 版本信息不是健康判断的必要条件。
      }
      return {
        ok: true,
        message: "Milvus 连接正常",
        version,
        latencyMs: Math.round(performance.now() - startedAt)
      };
    } catch (error) {
      return {
        ok: false,
        message: errorMessage(error),
        latencyMs: Math.round(performance.now() - startedAt)
      };
    }
  }

  async listDatabases(): Promise<DatabaseSummary[]> {
    try {
      const response = (await this.client.listDatabases({
        timeout: this.config.timeoutMs
      })) as UnknownRecord;
      assertMilvusResponse(response, "列出数据库");
      const names: unknown[] = response.db_names ?? response.data ?? [];
      const ids: unknown[] = response.db_ids ?? [];
      const timestamps: unknown[] =
        response.created_utc_timestamps ?? response.created_timestamp ?? [];
      return names.map((name, index) => ({
        name: String(name),
        id: ids[index] !== undefined ? String(ids[index]) : undefined,
        createdAt: toIso(timestamps[index])
      }));
    } catch (error) {
      throw mapUpstreamError(error, "Milvus");
    }
  }

  async listCollections(database: string): Promise<CollectionSummary[]> {
    try {
      const response = (await this.client.showCollections({
        db_name: database,
        timeout: this.config.timeoutMs
      } as any)) as UnknownRecord;
      assertMilvusResponse(response, "列出集合");
      const rows: UnknownRecord[] = response.data ?? [];
      if (rows.length > 0) {
        return rows.map((row) => ({
          name: String(row.name ?? row.collection_name),
          id: row.id !== undefined ? String(row.id) : undefined,
          createdAt: toIso(row.timestamp ?? row.created_utc_timestamp),
          loadedPercentage:
            row.loadedPercentage !== undefined
              ? Number(row.loadedPercentage)
              : undefined
        }));
      }
      const names: unknown[] = response.collection_names ?? [];
      const ids: unknown[] = response.collection_ids ?? [];
      const timestamps: unknown[] = response.created_utc_timestamps ?? [];
      return names.map((name, index) => ({
        name: String(name),
        id: ids[index] !== undefined ? String(ids[index]) : undefined,
        createdAt: toIso(timestamps[index])
      }));
    } catch (error) {
      throw mapUpstreamError(error, "Milvus");
    }
  }

  async getCollectionDetail(
    database: string,
    collection: string
  ): Promise<CollectionDetail> {
    let description: UnknownRecord;
    try {
      description = (await this.client.describeCollection({
        db_name: database,
        collection_name: collection,
        timeout: this.config.timeoutMs
      } as any)) as UnknownRecord;
      assertMilvusResponse(description, "获取集合结构");
    } catch (error) {
      throw mapUpstreamError(error, "Milvus");
    }

    const [statisticsResult, indexesResult, partitionsResult, loadResult] =
      await Promise.allSettled([
        this.client.getCollectionStatistics({
          db_name: database,
          collection_name: collection,
          timeout: this.config.timeoutMs
        } as any),
        this.client.describeIndex({
          db_name: database,
          collection_name: collection,
          timeout: this.config.timeoutMs
        } as any),
        this.client.showPartitions({
          db_name: database,
          collection_name: collection,
          timeout: this.config.timeoutMs
        } as any),
        this.client.getLoadState({
          db_name: database,
          collection_name: collection,
          timeout: this.config.timeoutMs
        } as any)
      ]);

    const warnings: string[] = [];
    const settled = <T>(
      result: PromiseSettledResult<T>,
      label: string
    ): T | undefined => {
      if (result.status === "rejected") {
        warnings.push(`${label}获取失败：${errorMessage(result.reason)}`);
        return undefined;
      }
      try {
        assertMilvusResponse(result.value as UnknownRecord, label);
        return result.value;
      } catch (error) {
        warnings.push(errorMessage(error));
        return undefined;
      }
    };

    const statistics = settled(statisticsResult, "集合统计") as
      | UnknownRecord
      | undefined;
    const indexes = settled(indexesResult, "索引信息") as
      | UnknownRecord
      | undefined;
    const partitions = settled(partitionsResult, "分区信息") as
      | UnknownRecord
      | undefined;
    const load = settled(loadResult, "加载状态") as UnknownRecord | undefined;

    const schema = description.schema ?? description;
    const fields: FieldInfo[] = (schema.fields ?? []).map(normalizeField);
    const indexRows: IndexInfo[] = (indexes?.index_descriptions ?? []).map(
      normalizeIndex
    );
    const partitionNames: unknown[] = partitions?.partition_names ?? [];
    const partitionIds: unknown[] =
      partitions?.partitionIDs ?? partitions?.partition_ids ?? [];
    const partitionTimes: unknown[] =
      partitions?.created_utc_timestamps ?? [];
    const partitionLoads: unknown[] =
      partitions?.inMemory_percentages ?? partitions?.in_memory_percentages ?? [];
    const partitionRows: PartitionInfo[] = partitionNames.map((name, index) => ({
      name: String(name),
      id:
        partitionIds[index] !== undefined
          ? String(partitionIds[index])
          : undefined,
      createdAt: toIso(partitionTimes[index]),
      loadedPercentage:
        partitionLoads[index] !== undefined
          ? Number(partitionLoads[index])
          : undefined
    }));
    const loadState = load ? normalizeLoadState(load) : {};
    const statsData = statistics?.data ?? keyValuePairs(statistics?.stats);
    const aliases = Array.isArray(description.aliases)
      ? description.aliases.map(String)
      : description.aliases
        ? [String(description.aliases)]
        : [];

    return {
      database,
      name: String(schema.name ?? description.collection_name ?? collection),
      id:
        description.collectionID !== undefined
          ? String(description.collectionID)
          : description.collection_id !== undefined
            ? String(description.collection_id)
            : undefined,
      description: schema.description || description.description || undefined,
      aliases,
      createdAt: toIso(
        description.created_utc_timestamp ?? description.created_timestamp
      ),
      consistencyLevel:
        description.consistency_level !== undefined
          ? String(description.consistency_level)
          : undefined,
      shardCount:
        Number(description.shards_num ?? description.num_shards) || undefined,
      partitionCount:
        Number(description.num_partitions) || partitionRows.length,
      autoId: Boolean(schema.autoID ?? schema.auto_id),
      dynamicFieldEnabled: Boolean(
        schema.enable_dynamic_field ?? schema.enableDynamicField
      ),
      rowCount:
        statsData?.row_count !== undefined
          ? String(statsData.row_count)
          : undefined,
      loadState: loadState.state,
      loadProgress: loadState.progress,
      fields,
      indexes: indexRows,
      partitions: partitionRows,
      warnings
    };
  }

  private async ensureLoaded(database: string, collection: string): Promise<void> {
    try {
      const response = (await this.client.getLoadState({
        db_name: database,
        collection_name: collection,
        timeout: this.config.timeoutMs
      } as any)) as UnknownRecord;
      assertMilvusResponse(response, "获取加载状态");
      const state = normalizeLoadState(response);
      if (state.state === "未加载" || state.state === "不存在") {
        throw new AppError(
          409,
          "COLLECTION_NOT_LOADED",
          `集合 ${collection} 尚未加载，请先在外部完成加载`
        );
      }
    } catch (error) {
      throw mapUpstreamError(error, "Milvus");
    }
  }

  async scalarQuery(request: ScalarQueryRequest): Promise<ScalarQueryResponse> {
    const startedAt = performance.now();
    await this.ensureLoaded(request.database, request.collection);
    try {
      const common = {
        db_name: request.database,
        collection_name: request.collection,
        filter: request.filter,
        partition_names:
          request.partitionNames.length > 0 ? request.partitionNames : undefined,
        timeout: this.config.timeoutMs
      };
      const [queryResponse, countResponse] = (await Promise.all([
        this.client.query({
          ...common,
          output_fields: request.outputFields,
          limit: request.limit,
          offset: request.offset
        } as any),
        this.client.count({
          ...common,
          expr: request.filter
        } as any)
      ])) as [UnknownRecord, UnknownRecord];
      assertMilvusResponse(queryResponse, "标量查询");
      assertMilvusResponse(countResponse, "统计匹配数量");
      const rows = Array.isArray(queryResponse.data)
        ? queryResponse.data.map(asRecord)
        : [];
      return {
        rows,
        total: normalizeCount(countResponse),
        limit: request.limit,
        offset: request.offset,
        elapsedMs: Math.round(performance.now() - startedAt)
      };
    } catch (error) {
      throw mapUpstreamError(error, "Milvus");
    }
  }

  async vectorQuery(
    request: VectorQueryRequest,
    embedding: number[]
  ): Promise<VectorQueryResponse> {
    const startedAt = performance.now();
    await this.ensureLoaded(request.database, request.collection);
    const detail = await this.getCollectionDetail(
      request.database,
      request.collection
    );
    const vectorField = detail.fields.find(
      (field) => field.name === request.vectorField
    );
    if (!vectorField) {
      throw new AppError(404, "VECTOR_FIELD_NOT_FOUND", "指定的向量字段不存在");
    }
    if (vectorField.dataType !== "FLOAT_VECTOR") {
      throw new AppError(
        422,
        "UNSUPPORTED_VECTOR_TYPE",
        `文本嵌入仅支持 FLOAT_VECTOR，当前字段类型为 ${vectorField.dataType}`
      );
    }
    if (vectorField.dimension && vectorField.dimension !== embedding.length) {
      throw new AppError(
        422,
        "EMBEDDING_DIMENSION_MISMATCH",
        `嵌入模型输出 ${embedding.length} 维，但字段 ${request.vectorField} 需要 ${vectorField.dimension} 维`,
        {
          database: request.database,
          collection: request.collection,
          vectorField: request.vectorField,
          embeddingDimension: embedding.length,
          fieldDimension: vectorField.dimension
        }
      );
    }
    const index = detail.indexes.find(
      (candidate) => candidate.fieldName === request.vectorField
    );
    const metricType = index?.metricType || "COSINE";
    try {
      const response = (await this.client.search({
        db_name: request.database,
        collection_name: request.collection,
        anns_field: request.vectorField,
        data: [embedding],
        filter: request.filter,
        output_fields: request.outputFields,
        partition_names:
          request.partitionNames.length > 0 ? request.partitionNames : undefined,
        limit: request.limit,
        metric_type: metricType,
        timeout: this.config.timeoutMs
      } as any)) as UnknownRecord;
      assertMilvusResponse(response, "向量查询");
      let rawResults: unknown = response.results ?? response.data ?? [];
      if (
        Array.isArray(rawResults) &&
        rawResults.length === 1 &&
        Array.isArray(rawResults[0])
      ) {
        rawResults = rawResults[0];
      }
      const results = Array.isArray(rawResults)
        ? rawResults.map(asRecord)
        : [];
      return {
        results,
        embeddingDimension: embedding.length,
        metricType,
        elapsedMs: Math.round(performance.now() - startedAt)
      };
    } catch (error) {
      throw mapUpstreamError(error, "Milvus");
    }
  }
}
