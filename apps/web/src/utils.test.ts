import { describe, expect, it } from "vitest";
import type { FieldInfo } from "@milvus-adminer/shared";
import {
  formatCount,
  isDenseFloatVector,
  isVectorField,
  renderValue
} from "./utils";

const field = (dataType: string): FieldInfo => ({
  name: "field",
  dataType,
  isPrimary: false,
  autoId: false,
  nullable: false,
  isPartitionKey: false,
  isClusteringKey: false,
  params: {}
});

describe("UI utilities", () => {
  it("识别仅由嵌入查询支持的向量字段", () => {
    expect(isVectorField(field("BINARY_VECTOR"))).toBe(true);
    expect(isDenseFloatVector(field("FLOAT_VECTOR"))).toBe(true);
    expect(isDenseFloatVector(field("FLOAT16_VECTOR"))).toBe(false);
  });

  it("格式化大整数和复杂值", () => {
    expect(formatCount("1000000")).toMatch(/1[,，]000[,，]000/);
    expect(renderValue({ id: "1" })).toBe('{"id":"1"}');
  });
});
