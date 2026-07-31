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
  Switch,
  Typography
} from "antd";
import { SearchOutlined } from "@ant-design/icons";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import type {
  CollectionDetail,
  VectorQueryRequest
} from "@milvus-adminer/shared";
import { api } from "../api";
import { errorText, isDenseFloatVector, isVectorField } from "../utils";
import { ResultTable } from "./ResultTable";

interface Props {
  detail: CollectionDetail;
  disabled: boolean;
  disabledReason?: string;
}

interface FormValues {
  text: string;
  vectorField: string;
  filter: string;
  outputFields: string[];
  partitionNames: string[];
  limit: number;
  rerankEnabled: boolean;
  rerankField?: string;
  candidateLimit?: number;
}

export function VectorQueryPanel({ detail, disabled, disabledReason }: Props) {
  const [form] = Form.useForm<FormValues>();
  const rerankEnabled = Form.useWatch("rerankEnabled", form);
  const finalLimit = Form.useWatch("limit", form) ?? 10;
  const query = useMutation({ mutationFn: api.vectorQuery });
  const vectorFields = useMemo(
    () => detail.fields.filter(isDenseFloatVector),
    [detail.fields]
  );
  const defaultFields = useMemo(
    () =>
      detail.fields
        .filter((field) => !isVectorField(field))
        .map((field) => field.name),
    [detail.fields]
  );
  const rerankFields = useMemo(
    () => detail.fields.filter((field) => field.dataType === "VARCHAR"),
    [detail.fields]
  );

  useEffect(() => {
    form.setFieldsValue({
      text: "",
      vectorField: vectorFields[0]?.name,
      filter: "",
      outputFields: defaultFields,
      partitionNames: [],
      limit: 10,
      rerankEnabled: false,
      rerankField: rerankFields[0]?.name,
      candidateLimit: 40
    });
    query.reset();
  }, [
    detail.database,
    detail.name,
    defaultFields,
    form,
    rerankFields,
    vectorFields
  ]);

  const noVectorField = vectorFields.length === 0;
  const effectiveDisabled = disabled || noVectorField;

  const submit = (values: FormValues) =>
    query.mutate({
      database: detail.database,
      collection: detail.name,
      text: values.text,
      vectorField: values.vectorField,
      filter: values.filter ?? "",
      outputFields: values.outputFields ?? [],
      partitionNames: values.partitionNames ?? [],
      limit: values.limit ?? 10,
      rerank: values.rerankEnabled
        ? {
            field: values.rerankField!,
            candidateLimit: values.candidateLimit ?? 40
          }
        : undefined
    });

  return (
    <div className="query-panel">
      {(effectiveDisabled || disabledReason) && (
        <Alert
          type="warning"
          showIcon
          message={
            disabledReason ||
            (noVectorField
              ? "当前集合没有可用的 FLOAT_VECTOR 字段"
              : "当前集合不可查询")
          }
        />
      )}
      <Form<FormValues>
        form={form}
        layout="vertical"
        onFinish={submit}
        disabled={effectiveDisabled}
      >
        <Form.Item
          name="text"
          label="查询文本"
          rules={[{ required: true, message: "请输入要检索的文本" }]}
        >
          <Input.TextArea
            rows={4}
            showCount
            maxLength={16_384}
            placeholder="输入自然语言，后端会调用配置的嵌入模型生成查询向量"
          />
        </Form.Item>
        <Row gutter={16}>
          <Col xs={24} xl={8}>
            <Form.Item
              name="vectorField"
              label="向量字段"
              rules={[{ required: true }]}
            >
              <Select
                options={vectorFields.map((field) => ({
                  value: field.name,
                  label: `${field.name} · ${field.dimension ?? "?"} 维`
                }))}
              />
            </Form.Item>
          </Col>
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
          <Col xs={24} xl={6}>
            <Form.Item
              name="limit"
              label="Top K"
              rules={[{ required: true }]}
            >
              <InputNumber min={1} max={100} style={{ width: "100%" }} />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={16}>
          <Col xs={24} xl={14}>
            <Form.Item name="filter" label="预过滤表达式（可选）">
              <Input
                maxLength={8192}
                placeholder={'例如：category == "document"'}
              />
            </Form.Item>
          </Col>
          <Col xs={24} xl={10}>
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
        </Row>
        <div className="rerank-settings">
          <Form.Item
            name="rerankEnabled"
            label="后续重排"
            valuePropName="checked"
            tooltip={
              rerankFields.length === 0
                ? "当前集合没有 VARCHAR 字段，无法构造重排文档"
                : "先扩大 Milvus 候选集，再由重排模型选出最终 Top K"
            }
          >
            <Switch
              disabled={rerankFields.length === 0}
              checkedChildren="启用"
              unCheckedChildren="关闭"
            />
          </Form.Item>
          {rerankEnabled && (
            <Row gutter={16}>
              <Col xs={24} xl={14}>
                <Form.Item
                  name="rerankField"
                  label="重排文本字段"
                  rules={[{ required: true, message: "请选择 VARCHAR 文本字段" }]}
                >
                  <Select
                    options={rerankFields.map((field) => ({
                      value: field.name,
                      label: `${field.name} · 最长 ${field.maxLength ?? "?"}`
                    }))}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} xl={10}>
                <Form.Item
                  name="candidateLimit"
                  label="Milvus 候选数"
                  dependencies={["limit"]}
                  rules={[
                    { required: true, message: "请输入候选数" },
                    ({ getFieldValue }) => ({
                      validator(_, value) {
                        const limit = getFieldValue("limit") ?? 10;
                        return typeof value === "number" && value >= limit
                          ? Promise.resolve()
                          : Promise.reject(
                              new Error("候选数不能小于最终 Top K")
                            );
                      }
                    })
                  ]}
                >
                  <InputNumber
                    min={finalLimit}
                    max={100}
                    style={{ width: "100%" }}
                  />
                </Form.Item>
              </Col>
            </Row>
          )}
        </div>
        <Button
          type="primary"
          htmlType="submit"
          icon={<SearchOutlined />}
          loading={query.isPending}
        >
          生成向量并检索
        </Button>
      </Form>

      {query.error && (
        <Alert
          className="query-result"
          type="error"
          showIcon
          message="向量查询失败"
          description={errorText(query.error)}
        />
      )}
      {query.data && (
        <div className="query-result">
          <Space className="result-meta" wrap>
            <Typography.Text strong>
              返回 {query.data.results.length} 条
            </Typography.Text>
            <Typography.Text type="secondary">
              {query.data.embeddingDimension} 维 · {query.data.metricType}
            </Typography.Text>
            <Typography.Text type="secondary">
              总耗时 {query.data.elapsedMs} ms
            </Typography.Text>
            {query.data.rerank && (
              <>
                <Typography.Text type="success">
                  已重排：{query.data.rerank.candidateCount} →{" "}
                  {query.data.rerank.resultCount}
                </Typography.Text>
                <Typography.Text type="secondary">
                  {query.data.rerank.model} · {query.data.rerank.elapsedMs} ms
                </Typography.Text>
              </>
            )}
          </Space>
          <ResultTable rows={query.data.results} />
        </div>
      )}
    </div>
  );
}
