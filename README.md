# Milvus Adminer

Milvus Adminer 是一个使用 TypeScript 开发的只读 Milvus WebUI。它在一个 Docker 容器内同时运行 React 前端和 Fastify 后端，支持数据库/集合浏览、集合详情、标量查询，以及通过 OpenAI 兼容接口执行文本向量查询和可选重排。

## 功能

- 数据库和集合两级列表，选择状态保存在 URL 中。
- 展示集合实体数、加载状态、schema、索引、分区、分片和一致性配置。
- 直接输入 Milvus filter 表达式，选择输出字段和分区并分页查看结果。
- 输入自然语言，由 OpenAI 兼容 `/v1/embeddings` 接口生成向量后执行 ANN 查询。
- 可扩大 Milvus 候选集并通过独立的 `/v1/rerank` 服务进行后续重排。
- 自动校验嵌入维度与 `FLOAT_VECTOR` 字段维度。
- Milvus 凭据、嵌入 API Key 和重排 API Key 只存在于后端环境变量中。
- 只读模式，不创建、删除、写入、加载或释放任何 Milvus 资源。

## Docker 部署

当前环境的 Milvus 位于宿主机 `127.0.0.1:19530`，嵌入与重排服务分别位于 `192.168.0.170:8001` 和 `192.168.0.170:8003`。普通 Docker bridge 无法访问宿主机回环地址上的 Milvus，因此 Compose 默认在 Linux 上使用 host 网络，并让 WebUI 本身继续只监听 `127.0.0.1`。

```bash
docker compose up -d --build
```

所有连接、端口和模型参数都直接配置在 `compose.yaml` 的 `environment` 区域，不读取 `.env` 文件。访问 <http://127.0.0.1:3000>。查看运行状态：

```bash
docker compose ps
docker compose logs -f milvus-adminer
curl http://127.0.0.1:3000/api/status
```

停止服务：

```bash
docker compose down
```

最终运行时只有 `milvus-adminer` 一个容器。Dockerfile 的多个阶段仅用于编译和缩小镜像，不会产生多个运行容器。

### 改用容器网络

如果 Milvus 改为监听可被容器访问的地址，或可以通过 Docker 容器名访问，可以删除 `network_mode: host`，恢复端口映射，并将地址改为 `host.docker.internal` 或容器 DNS 名。当前部署保留 host 网络是为了访问宿主机回环地址上的 Milvus。

## Compose 配置

如需调整连接信息，直接编辑 `compose.yaml`。当前完整配置如下：

| 变量 | Compose 中的值 | 说明 |
| --- | --- | --- |
| `APP_HOST` | `127.0.0.1` | WebUI 在宿主机网络中的监听地址 |
| `APP_PORT` | `3000` | WebUI 监听端口 |
| `MILVUS_ADDRESS` | `127.0.0.1:19530` | Milvus gRPC 地址 |
| `MILVUS_TOKEN` | 空 | Milvus token，设置后优先于用户名密码 |
| `MILVUS_USERNAME` / `MILVUS_PASSWORD` | 空 | Milvus 用户名和密码 |
| `MILVUS_SSL` | `false` | 是否启用 TLS |
| `MILVUS_TIMEOUT_MS` | `10000` | Milvus 请求超时 |
| `EMBEDDING_BASE_URL` | `http://192.168.0.170:8001/v1` | OpenAI 兼容嵌入 API base URL |
| `EMBEDDING_API_KEY` | 空 | 嵌入 API Key，无鉴权服务可留空 |
| `EMBEDDING_MODEL` | `../chat_model/Qwen3-Embedding-4B-Q8_0.gguf` | `/v1/embeddings` 请求中的模型 ID |
| `EMBEDDING_TIMEOUT_MS` | `30000` | 嵌入请求超时 |
| `RERANK_BASE_URL` | `http://192.168.0.170:8003/v1` | 重排 API base URL |
| `RERANK_API_KEY` | 空 | 重排 API Key，无鉴权服务可留空 |
| `RERANK_MODEL` | `../chat_model/bge-reranker-v2-m3-Q8_0.gguf` | `/v1/rerank` 请求中的模型 ID |
| `RERANK_TIMEOUT_MS` | `30000` | 重排请求超时 |
| `QUERY_MAX_LIMIT` | `1000` | 标量查询单页最大记录数 |
| `VECTOR_MAX_TOP_K` | `100` | 向量查询最大 Top K |
| `LOG_LEVEL` | `info` | Fastify/Pino 日志等级 |

模型 ID 应与各服务的 `/v1/models` 返回值一致。应用不会写死向量维度：每次查询都会比较嵌入服务实际返回的向量长度与当前数据库、集合和向量字段声明的维度，不匹配时返回包含完整上下文的校验错误。旧的 `OPENAI_BASE_URL`、`OPENAI_API_KEY` 和 `OPENAI_EMBEDDING_MODEL` 仍可作为嵌入配置的兼容回退。

## 查询说明

标量查询直接接受 Milvus filter，例如：

```text
id IN [1, 2, 3]
age >= 18 AND status == "active"
title LIKE "hello%"
metadata["language"] == "zh"
```

每页默认 50 条、最大 1000 条。Milvus 的 offset 查询要求 `offset + limit <= 16384`，WebUI 会阻止超出这一窗口的翻页。查询总数仍会独立显示。

向量查询仅对 `FLOAT_VECTOR` 字段开放。搜索度量优先读取该字段的索引配置；没有可用索引信息时使用 `COSINE`。默认不返回向量字段，避免生成过大的响应，但可以手动勾选。

向量查询可选启用后续重排。启用后，Top K 表示最终条数，Milvus 候选数控制送入重排模型的候选规模；重排文本必须来自当前集合的 `VARCHAR` 字段。服务返回的原始 `relevance_score` 会先经过 Sigmoid，再以 `[0, 1]` 范围的 `rerankScore` 显示，同时保留原始 Milvus `score` 或 `distance`。

## 本地开发

要求 Node.js 24 LTS 和 npm。

```bash
npm install
npm run dev
```

- 前端开发服务器：<http://127.0.0.1:5173>
- 后端 API：<http://127.0.0.1:3000>

Vite 会把 `/api` 代理到后端。直接在宿主机开发时，需要把连接地址改为本机地址：

```bash
MILVUS_ADDRESS=127.0.0.1:19530 \
EMBEDDING_BASE_URL=http://192.168.0.170:8001/v1 \
RERANK_BASE_URL=http://192.168.0.170:8003/v1 \
npm run dev
```

质量检查：

```bash
npm run typecheck
npm test
npm run build
```

## API

- `GET /api/health/live`
- `GET /api/status`
- `GET /api/databases`
- `GET /api/databases/:database/collections`
- `GET /api/databases/:database/collections/:collection`
- `POST /api/queries/scalar`
- `POST /api/queries/vector`

所有错误使用统一结构：

```json
{
  "error": {
    "code": "EMBEDDING_DIMENSION_MISMATCH",
    "message": "嵌入模型输出 1024 维，但字段 vector 需要 768 维",
    "requestId": "req-1"
  }
}
```

## 安全边界

WebUI 没有应用内登录，Compose 因此默认只监听 `127.0.0.1`。如果改为 `0.0.0.0`，应仅在可信内网使用，或在前面配置带鉴权的反向代理。后端日志会脱敏 Authorization、Milvus 密码/token、嵌入 API Key 和重排 API Key。
