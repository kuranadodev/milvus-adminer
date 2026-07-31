import type { FieldInfo } from "@milvus-adminer/shared";

export function isVectorField(field: FieldInfo): boolean {
  return field.dataType.includes("VECTOR");
}

export function isDenseFloatVector(field: FieldInfo): boolean {
  return field.dataType === "FLOAT_VECTOR";
}

export function formatCount(value?: string): string {
  if (value === undefined) {
    return "—";
  }
  try {
    return BigInt(value).toLocaleString("zh-CN");
  } catch {
    return value;
  }
}

export function formatDate(value?: string): string {
  if (!value) {
    return "—";
  }
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? value
    : new Intl.DateTimeFormat("zh-CN", {
        dateStyle: "medium",
        timeStyle: "medium"
      }).format(date);
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function renderValue(value: unknown): string {
  if (value === null) {
    return "null";
  }
  if (value === undefined) {
    return "—";
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return String(value);
}
