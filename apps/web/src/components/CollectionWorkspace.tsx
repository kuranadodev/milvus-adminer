import {
  Alert,
  Card,
  Col,
  Descriptions,
  Empty,
  Progress,
  Row,
  Space,
  Spin,
  Statistic,
  Table,
  Tabs,
  Tag,
  Typography
} from "antd";
import {
  ApartmentOutlined,
  DatabaseOutlined,
  FieldTimeOutlined,
  PartitionOutlined
} from "@ant-design/icons";
import type { CollectionDetail } from "@milvus-adminer/shared";
import { errorText, formatCount, formatDate } from "../utils";
import { ScalarQueryPanel } from "./ScalarQueryPanel";
import { VectorQueryPanel } from "./VectorQueryPanel";
import { BoundedValueCell } from "./ResultTable";

interface Props {
  detail?: CollectionDetail;
  loading: boolean;
  error?: unknown;
}

function DetailOverview({ detail }: { detail: CollectionDetail }) {
  return (
    <Space direction="vertical" size={18} style={{ width: "100%" }}>
      {detail.warnings.map((warning) => (
        <Alert key={warning} type="warning" showIcon message={warning} />
      ))}
      <Row gutter={[16, 16]}>
        <Col xs={12} lg={6}>
          <Card size="small">
            <Statistic
              title="实体数"
              value={formatCount(detail.rowCount)}
              prefix={<DatabaseOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} lg={6}>
          <Card size="small">
            <Statistic
              title="字段"
              value={detail.fields.length}
              prefix={<ApartmentOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} lg={6}>
          <Card size="small">
            <Statistic
              title="分区"
              value={detail.partitionCount}
              prefix={<PartitionOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} lg={6}>
          <Card size="small">
            <Statistic
              title="分片"
              value={detail.shardCount ?? "—"}
              prefix={<FieldTimeOutlined />}
            />
          </Card>
        </Col>
      </Row>

      <Card title="集合元数据" size="small">
        <Descriptions size="small" column={{ xs: 1, md: 2, xl: 3 }}>
          <Descriptions.Item label="Collection ID">
            {detail.id || "—"}
          </Descriptions.Item>
          <Descriptions.Item label="加载状态">
            <Space>
              <Tag
                color={
                  detail.loadState === "已加载"
                    ? "success"
                    : detail.loadState === "加载中"
                      ? "processing"
                      : "default"
                }
              >
                {detail.loadState || "未知"}
              </Tag>
              {detail.loadProgress !== undefined && (
                <Progress
                  type="circle"
                  size={28}
                  percent={detail.loadProgress}
                  showInfo={false}
                />
              )}
            </Space>
          </Descriptions.Item>
          <Descriptions.Item label="一致性级别">
            {detail.consistencyLevel || "—"}
          </Descriptions.Item>
          <Descriptions.Item label="创建时间">
            {formatDate(detail.createdAt)}
          </Descriptions.Item>
          <Descriptions.Item label="自动主键">
            {detail.autoId ? "是" : "否"}
          </Descriptions.Item>
          <Descriptions.Item label="动态字段">
            {detail.dynamicFieldEnabled ? "启用" : "关闭"}
          </Descriptions.Item>
          <Descriptions.Item label="别名">
            {detail.aliases.length
              ? detail.aliases.map((alias) => <Tag key={alias}>{alias}</Tag>)
              : "—"}
          </Descriptions.Item>
          <Descriptions.Item label="描述" span={2}>
            {detail.description || "—"}
          </Descriptions.Item>
        </Descriptions>
      </Card>

      <Card title="字段结构" size="small">
        <Table
          className="bounded-table"
          size="small"
          tableLayout="fixed"
          rowKey="name"
          pagination={false}
          scroll={{ x: 900 }}
          dataSource={detail.fields}
          columns={[
            {
              title: "字段",
              dataIndex: "name",
              fixed: "left",
              width: 180,
              render: (name, field) => (
                <Space align="start">
                  <BoundedValueCell value={name} title="字段名" />
                  {field.isPrimary && <Tag color="gold">主键</Tag>}
                </Space>
              )
            },
            {
              title: "类型",
              dataIndex: "dataType",
              width: 170,
              render: (value) => <BoundedValueCell value={value} title="类型" />
            },
            {
              title: "维度/长度",
              width: 130,
              render: (_value, field) =>
                field.dimension ?? field.maxLength ?? "—"
            },
            {
              title: "可空",
              dataIndex: "nullable",
              width: 80,
              render: (value) => (value ? "是" : "否")
            },
            {
              title: "自动生成",
              dataIndex: "autoId",
              width: 100,
              render: (value) => (value ? "是" : "否")
            },
            {
              title: "分区键",
              dataIndex: "isPartitionKey",
              width: 90,
              render: (value) => (value ? "是" : "否")
            },
            {
              title: "参数",
              dataIndex: "params",
              render: (value) => (
                <BoundedValueCell value={value} title="字段参数" code />
              )
            }
          ]}
        />
      </Card>

      <Card title="索引" size="small">
        <Table
          className="bounded-table"
          size="small"
          tableLayout="fixed"
          rowKey={(row) => `${row.fieldName}:${row.name}`}
          pagination={false}
          locale={{ emptyText: "该集合没有可展示的索引" }}
          scroll={{ x: 900 }}
          dataSource={detail.indexes}
          columns={[
            {
              title: "字段",
              dataIndex: "fieldName",
              width: 160,
              render: (value) => <BoundedValueCell value={value} title="字段" />
            },
            {
              title: "索引名",
              dataIndex: "name",
              width: 180,
              render: (value) => <BoundedValueCell value={value} title="索引名" />
            },
            {
              title: "类型",
              dataIndex: "indexType",
              width: 140,
              render: (value) => <BoundedValueCell value={value} title="索引类型" />
            },
            { title: "度量", dataIndex: "metricType", width: 110 },
            {
              title: "状态",
              dataIndex: "state",
              width: 130,
              render: (value) => (
                <Tag color={String(value).includes("Finished") ? "success" : "blue"}>
                  {value || "—"}
                </Tag>
              )
            },
            { title: "已索引行", dataIndex: "indexedRows", width: 120 },
            { title: "待索引行", dataIndex: "pendingRows", width: 120 },
            {
              title: "参数",
              dataIndex: "params",
              render: (value) => (
                <BoundedValueCell value={value} title="索引参数" code />
              )
            }
          ]}
        />
      </Card>

      <Card title="分区" size="small">
        <Table
          className="bounded-table"
          size="small"
          tableLayout="fixed"
          rowKey="name"
          pagination={false}
          locale={{ emptyText: "暂无分区信息" }}
          scroll={{ x: 760 }}
          dataSource={detail.partitions}
          columns={[
            {
              title: "名称",
              dataIndex: "name",
              width: 220,
              render: (value) => <BoundedValueCell value={value} title="分区名称" />
            },
            {
              title: "ID",
              dataIndex: "id",
              width: 180,
              render: (value) => <BoundedValueCell value={value} title="分区 ID" />
            },
            {
              title: "创建时间",
              dataIndex: "createdAt",
              width: 200,
              render: formatDate
            },
            {
              title: "内存加载",
              dataIndex: "loadedPercentage",
              width: 160,
              render: (value) =>
                value === undefined ? "—" : <Progress percent={value} size="small" />
            }
          ]}
        />
      </Card>
    </Space>
  );
}

export function CollectionWorkspace({ detail, loading, error }: Props) {
  if (loading) {
    return (
      <div className="workspace-state">
        <Spin size="large" tip="正在读取集合详情" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="workspace-state">
        <Alert
          type="error"
          showIcon
          message="无法读取集合详情"
          description={errorText(error)}
        />
      </div>
    );
  }
  if (!detail) {
    return (
      <div className="workspace-state">
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="请选择一个集合以查看详情和执行查询"
        />
      </div>
    );
  }

  const queryDisabled =
    detail.loadState === "未加载" ||
    detail.loadState === "加载中" ||
    detail.loadState === "不存在";
  const disabledReason = queryDisabled
    ? `集合当前状态为“${detail.loadState}”，本管理器不会自动执行加载操作`
    : undefined;

  return (
    <div className="collection-workspace">
      <div className="workspace-heading">
        <div>
          <Typography.Title level={3}>{detail.name}</Typography.Title>
          <Typography.Text type="secondary">
            {detail.database} / {detail.name}
          </Typography.Text>
        </div>
        <Tag color="cyan">只读模式</Tag>
      </div>
      <Tabs
        defaultActiveKey="overview"
        destroyInactiveTabPane={false}
        items={[
          {
            key: "overview",
            label: "集合详情",
            children: <DetailOverview detail={detail} />
          },
          {
            key: "scalar",
            label: "标量查询",
            children: (
              <ScalarQueryPanel
                detail={detail}
                disabled={queryDisabled}
                disabledReason={disabledReason}
              />
            )
          },
          {
            key: "vector",
            label: "向量查询",
            children: (
              <VectorQueryPanel
                detail={detail}
                disabled={queryDisabled}
                disabledReason={disabledReason}
              />
            )
          }
        ]}
      />
    </div>
  );
}
