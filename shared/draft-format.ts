import { type StateRecord, isForbiddenKey } from "./expr";

function clampField(value: string, max = 160): string {
  const clean = value.replace(/\r?\n/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function formatDraftScalar(value: string | number | boolean): string {
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "—";
  }
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  return value;
}

/**
 * Shared deterministic draft text formatter used by both Paseo and Hermes.
 * Models cannot inject arbitrary prompt templates.
 */
export function formatIntelligentUiDraft(input: {
  title: string;
  actionId: string;
  actionLabel: string;
  state: StateRecord;
  computed: Record<string, number | string>;
}): string {
  const lines: string[] = [
    `[Intelligent UI: ${clampField(input.title, 100)}]`,
    `操作: ${clampField(input.actionLabel, 60)} (${clampField(input.actionId, 48)})`,
  ];

  const stateKeys = Object.keys(input.state).filter((k) => !isForbiddenKey(k)).slice(0, 24);
  if (stateKeys.length > 0) {
    lines.push("参数:");
    for (const key of stateKeys) {
      lines.push(`- ${key}: ${clampField(formatDraftScalar(input.state[key]))}`);
    }
  }

  const computedKeys = Object.keys(input.computed).filter((k) => !isForbiddenKey(k)).slice(0, 16);
  if (computedKeys.length > 0) {
    lines.push("计算结果:");
    for (const key of computedKeys) {
      const val = input.computed[key];
      const text = typeof val === "number" ? formatDraftScalar(val) : String(val);
      lines.push(`- ${key}: ${clampField(text)}`);
    }
  }

  return `${lines.join("\n")}\n`;
}
