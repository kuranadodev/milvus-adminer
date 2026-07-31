const LONG_CONSTRUCTORS = new Set(["Long", "Int64", "UInt64"]);

export function normalizeJson(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === undefined) {
    return undefined;
  }
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : String(value);
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (value instanceof Uint8Array) {
    return Array.from(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeJson(item, seen));
  }
  if (typeof value === "object") {
    if (seen.has(value)) {
      return "[Circular]";
    }
    const constructorName = value.constructor?.name;
    if (constructorName && LONG_CONSTRUCTORS.has(constructorName)) {
      return String(value);
    }
    seen.add(value);
    const output: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) {
      output[key] = normalizeJson(child, seen);
    }
    seen.delete(value);
    return output;
  }
  return String(value);
}

export function asRecord(value: unknown): Record<string, unknown> {
  const normalized = normalizeJson(value);
  return normalized && typeof normalized === "object" && !Array.isArray(normalized)
    ? (normalized as Record<string, unknown>)
    : { value: normalized };
}
