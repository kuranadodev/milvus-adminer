import {
  Alert,
  Button,
  Col,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Typography
} from "antd";
import { PlayCircleOutlined } from "@ant-design/icons";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import type {
  CollectionDetail,
  ScalarQueryRequest
} from "@milvus-adminer/shared";
import { api } from "../api";
import { errorText, isVectorField } from "../utils";
import { ResultTable } from "./ResultTable";

interface Props {
  detail: CollectionDetail;
  disabled: boolean;
  disabledReason?: string;
}

type FormValues = Pick<
  ScalarQueryRequest,
  "filter" | "outputFields" | "partitionNames" | "limit"
>;

export function ScalarQueryPanel({ detail, disabled, disabledReason }: Props) {
  const [form] = Form.useForm<FormValues>();
  const [lastRequest, setLastRequest] = useState<ScalarQueryRequest>();
  const defaultFields = useMemo(
    () =>
      detail.fields
        .filter((field) => !isVectorField(field))
        .map((field) => field.name),
    [detail.fields]
  );
  const query = useMutation({ mutationFn: api.scalarQuery });

  useEffect(() => {
    form.setFieldsValue({
      filter: "",
      outputFields: defaultFields,
      partitionNames: [],
      limit: 50
    });
    setLastRequest(undefined);
    query.reset();
  }, [detail.database, detail.name, defaultFields, form]);

  const execute = (request: ScalarQueryRequest) => {
    setLastRequest(request);
    query.mutate(request);
  };

  const submit = (values: FormValues) =>
    execute({
      database: detail.database,
      collection: detail.name,
      filter: values.filter ?? "",
      outputFields: values.outputFields ?? [],
      partitionNames: values.partitionNames ?? [],
      limit: values.limit ?? 50,
      offset: 0
    });

  const changePage = (page: number, pageSize: number) => {
    if (!lastRequest) {
      return;
    }
    const offset = (page - 1) * pageSize;
    if (offset + pageSize > 16_384) {
      return;
    }
    execute({ ...lastRequest, limit: pageSize, offset });
  };

  const total = Number(query.data?.total ?? 0);
  const browsableTotal = Math.min(
    Number.isSafeInteger(total) ? total : 16_384,
    16_384
  );

  return (
    <div className="query-panel">
      {disabled && (
        <Alert
          type="warning"
          showIcon
          message={disabledReason || "当前集合不可查询"}
        />
      )}
      <Form<FormValues>
        form={form}
        layout="vertical"
        onFinish={submit}
        disabled={disabled}
      >
        <Form.Item
          name="filter"
          label="Milvus 标量过滤表达式"
          tooltip='留空表示全部实体，例如：age >= 18 AND status == "active"'
        >
          <Input.TextArea
            rows={4}
            showCount
            maxLength={8192}
            spellCheck={false}
            placeholder={'例如：id IN [1, 2, 3] 或 title LIKE "hello%"'}
          />
        </Form.Item>
        <Row gutter={16}>
          <Col xs={24} xl={10}>
            <Form.Item name="outputFields" label="输出字段">
              <Select
                mode="multiple"
                maxTagCount="responsive"
                options={detail.fields.map((field) => ({
                  value: field.name,
                  label: `${field.name} · ${field.dataType}`
                }))}
              />
            </Form.Item>
          </Col>
          <Col xs={24} xl={8}>
            <Form.Item name="partitionNames" label="限定分区">
              <Select
                mode="multiple"
                allowClear
                placeholder="全部分区"
                options={detail.partitions.map((partition) => ({
                  value: partition.name,
                  label: partition.name
                }))}
              />
            </Form.Item>
          </Col>
          <Col xs={24} xl={6}>
            <Form.Item
              name="limit"
              label="每页数量"
              rules={[{ required: true }]}
            >
              <InputNumber min={1} max={1000} style={{ width: "100%" }} />
            </Form.Item>
          </Col>
        </Row>
        <Button
          type="primary"
          htmlType="submit"
          icon={<PlayCircleOutlined />}
          loading={query.isPending}
        >
          执行标量查询
        </Button>
      </Form>

      {query.error && (
        <Alert
          className="query-result"
          type="error"
          showIcon
          message="查询失败"
          description={errorText(query.error)}
        />
      )}
      {query.data && (
        <div className="query-result">
          <Space className="result-meta" wrap>
            <Typography.Text strong>
              匹配总数：{query.data.total}
            </Typography.Text>
            <Typography.Text type="secondary">
              本次耗时 {query.data.elapsedMs} ms
            </Typography.Text>
            {total > 16_384 && (
              <Typography.Text type="warning">
                Milvus offset 分页仅支持浏览前 16,384 条
              </Typography.Text>
            )}
          </Space>
          <ResultTable
            rows={query.data.rows}
            pagination={{
              current: Math.floor(query.data.offset / query.data.limit) + 1,
              pageSize: query.data.limit,
              total: browsableTotal,
              onChange: changePage
            }}
          />
        </div>
      )}
    </div>
  );
}
