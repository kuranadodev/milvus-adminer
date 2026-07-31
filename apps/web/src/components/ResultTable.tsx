import { Button, Modal, Table, Tag, Typography } from "antd";
import { useMemo, useState } from "react";
import type { ColumnsType } from "antd/es/table";
import { renderValue } from "../utils";

interface ResultTableProps {
  rows: Record<string, unknown>[];
  loading?: boolean;
  pagination?: false | {
    current: number;
    pageSize: number;
    total: number;
    onChange: (page: number, pageSize: number) => void;
  };
}

interface BoundedValueCellProps {
  value: unknown;
  title?: string;
  code?: boolean;
  displayText?: string;
}

export function BoundedValueCell({
  value,
  title = "字段值",
  code,
  displayText
}: BoundedValueCellProps) {
  const [open, setOpen] = useState(false);
  const text = displayText ?? renderValue(value);
  const complex = typeof value === "object" && value !== null;
  const characters = Array.from(text);
  const expandable = complex || characters.length > 32;
  const preview =
    characters.length > 120
      ? `${characters.slice(0, 120).join("")}…`
      : text;
  return (
    <div className="bounded-cell">
      <Typography.Text
        className="bounded-cell-preview"
        code={code ?? complex}
        title={!expandable ? text : undefined}
      >
        {preview}
      </Typography.Text>
      {expandable && (
        <Button type="link" size="small" onClick={() => setOpen(true)}>
          展开
        </Button>
      )}
      <Modal
        title={title}
        open={open}
        footer={null}
        width={760}
        onCancel={() => setOpen(false)}
      >
        <pre className="json-viewer">
          {complex ? JSON.stringify(value, null, 2) : text}
        </pre>
      </Modal>
    </div>
  );
}

export function ResultTable({
  rows,
  loading,
  pagination = false
}: ResultTableProps) {
  const columns = useMemo<ColumnsType<Record<string, unknown>>>(() => {
    const names: string[] = [];
    const seen = new Set<string>();
    for (const row of rows) {
      for (const name of Object.keys(row)) {
        if (!seen.has(name)) {
          seen.add(name);
          names.push(name);
        }
      }
    }
    const preferred = ["id", "rerankScore", "score", "distance"];
    names.sort((left, right) => {
      const leftIndex = preferred.indexOf(left);
      const rightIndex = preferred.indexOf(right);
      if (leftIndex >= 0 || rightIndex >= 0) {
        return (
          (leftIndex >= 0 ? leftIndex : preferred.length) -
          (rightIndex >= 0 ? rightIndex : preferred.length)
        );
      }
      return left.localeCompare(right);
    });
    return [
      {
        title: "#",
        key: "_rank",
        width: 64,
        fixed: "left",
        render: (_value, _row, index) => (
          <Tag color="blue">{index + 1}</Tag>
        )
      },
      ...names.map((name) => ({
        title: name,
        dataIndex: name,
        key: name,
        ellipsis: false,
        width:
          name === "rerankScore" || name === "score" || name === "distance"
            ? 130
            : 220,
        render: (value: unknown) => (
          <BoundedValueCell
            value={value}
            title={name}
            displayText={
              name === "rerankScore" && typeof value === "number"
                ? value.toFixed(6)
                : undefined
            }
          />
        )
      }))
    ];
  }, [rows]);

  return (
    <Table
      className="bounded-table"
      size="small"
      tableLayout="fixed"
      rowKey={(row) => String(rows.indexOf(row))}
      loading={loading}
      dataSource={rows}
      columns={columns}
      scroll={{ x: 64 + Math.max(columns.length - 1, 1) * 220 }}
      locale={{ emptyText: "暂无查询结果" }}
      pagination={
        pagination
          ? {
              current: pagination.current,
              pageSize: pagination.pageSize,
              total: pagination.total,
              showSizeChanger: true,
              pageSizeOptions: [20, 50, 100, 500, 1000],
              showTotal: (total) => `可浏览 ${total.toLocaleString()} 条`,
              onChange: pagination.onChange
            }
          : false
      }
    />
  );
}
