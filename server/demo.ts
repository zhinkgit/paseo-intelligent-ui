import type { AgentToolContext } from "@getpaseo/plugin/server";
import type { RenderIntelligentUiInput } from "../shared/schema";
import { publishIntelligentUiWidget } from "./tool";

type PaseoApi = AgentToolContext["paseo"];

const NATIVE_DEMO: RenderIntelligentUiInput = {
  title: "云端推理成本实时估算器",
  summary: "Native 受控交互组件演示：调整并发与 Token 量，实时联动指标卡与条形图，并可确认回填草稿。",
  mode: "native",
  native: {
    state: {
      rpm: 40,
      tokens_k: 8,
      tier: "balanced",
      cache_hit: true,
    },
    computed: {
      daily_calls: "rpm * 60 * 12",
      raw_cost: "round((rpm * 60 * 12 * tokens_k / 1000) * 0.012, 2)",
      cached_cost: "round((rpm * 60 * 12 * tokens_k / 1000) * 0.005, 2)",
      savings_pct: "round((1 - 0.005 / 0.012) * 100)",
    },
    blocks: [
      {
        type: "stack",
        direction: "row",
        gap: 10,
        children: [
          {
            type: "metric",
            label: "日均调用量 (12h)",
            value: "{{daily_calls}}",
            delta: "RPM: {{rpm}}",
            tone: "default",
          },
          {
            type: "metric",
            label: "基准日成本 ($)",
            value: "${{raw_cost}}",
            delta: "无缓存",
            tone: "warning",
          },
          {
            type: "metric",
            label: "开启缓存后 ($)",
            value: "${{cached_cost}}",
            delta: "节省 ~{{savings_pct}}%",
            tone: "success",
          },
        ],
      },
      {
        type: "controls",
        items: [
          {
            kind: "stepper",
            bind: "rpm",
            label: "每分钟请求数 (RPM)",
            min: 10,
            max: 200,
            step: 10,
            unit: "req/m",
          },
          {
            kind: "stepper",
            bind: "tokens_k",
            label: "单次平均 Token (K)",
            min: 2,
            max: 64,
            step: 2,
            unit: "K",
          },
          {
            kind: "select",
            bind: "tier",
            label: "延迟优先策略",
            options: [
              { label: "成本优先", value: "economy" },
              { label: "均衡模式", value: "balanced" },
              { label: "低延迟", value: "realtime" },
            ],
          },
          {
            kind: "toggle",
            bind: "cache_hit",
            label: "启用 Prompt Caching",
          },
        ],
      },
      {
        type: "bar_chart",
        items: [
          {
            label: "基准日成本",
            value: "{{raw_cost}}",
            displayValue: "${{raw_cost}}",
            tone: "warning",
          },
          {
            label: "缓存优化后",
            value: "{{cached_cost}}",
            displayValue: "${{cached_cost}}",
            tone: "success",
          },
        ],
      },
    ],
    actions: [
      { id: "apply_budget", label: "将当前参数填入草稿", variant: "primary" },
    ],
  },
};

const HTML_DEMO: RenderIntelligentUiInput = {
  title: "混合模式渲染架构图（受限零脚本 SVG）",
  summary: "HTML/SVG 零脚本静态预览演示：自动适配 Paseo 暗/亮色主题变量，含可折叠细节说明。",
  mode: "html",
  height: 320,
  html: {
    fallbackSummary:
      "展示 Agent -> Paseo Daemon (timeline.append) -> Native RN 渲染器 / Web 零脚本 SVG 沙箱的分层数据流。",
    code: `
<div class="stack">
  <div class="card">
    <span class="badge">Zero-Script SVG + Whitelist AST</span>
    <svg viewBox="0 0 640 160" role="img" aria-label="Hybrid UI Architecture">
      <rect x="10" y="45" width="130" height="70" rx="10" fill="var(--paseo-surface2)" stroke="var(--paseo-accent)" stroke-width="1.5" />
      <text x="75" y="75" text-anchor="middle" fill="var(--paseo-fg)" font-size="13" font-weight="600">Agent Tool</text>
      <text x="75" y="96" text-anchor="middle" fill="var(--paseo-fg-muted)" font-size="11">render_intelligent_ui</text>

      <line x1="140" y1="80" x2="200" y2="80" stroke="var(--paseo-fg-muted)" stroke-width="1.5" />
      <polygon points="200,80 192,75 192,85" fill="var(--paseo-fg-muted)" />

      <rect x="205" y="45" width="150" height="70" rx="10" fill="var(--paseo-surface2)" stroke="var(--paseo-border)" stroke-width="1.5" />
      <text x="280" y="75" text-anchor="middle" fill="var(--paseo-fg)" font-size="13" font-weight="600">Daemon Timeline</text>
      <text x="280" y="96" text-anchor="middle" fill="var(--paseo-fg-muted)" font-size="11">56 KiB + Schema 校验</text>

      <line x1="355" y1="68" x2="430" y2="42" stroke="var(--paseo-success)" stroke-width="1.5" />
      <line x1="355" y1="92" x2="430" y2="118" stroke="var(--paseo-accent)" stroke-width="1.5" />

      <rect x="435" y="14" width="195" height="54" rx="10" fill="var(--paseo-surface2)" stroke="var(--paseo-success)" stroke-width="1.5" />
      <text x="532" y="38" text-anchor="middle" fill="var(--paseo-fg)" font-size="12" font-weight="600">Native RN 受控组件</text>
      <text x="532" y="55" text-anchor="middle" fill="var(--paseo-fg-muted)" font-size="11">桌面 / Web / iOS / Android</text>

      <rect x="435" y="92" width="195" height="54" rx="10" fill="var(--paseo-surface2)" stroke="var(--paseo-accent)" stroke-width="1.5" />
      <text x="532" y="116" text-anchor="middle" fill="var(--paseo-fg)" font-size="12" font-weight="600">零脚本 HTML/SVG 预览</text>
      <text x="532" y="133" text-anchor="middle" fill="var(--paseo-fg-muted)" font-size="11">sandbox + AST 白名单重构</text>
    </svg>
  </div>
  <details>
    <summary>安全边界说明（原生零脚本折叠）</summary>
    <p class="muted">此区域经过命名空间感知 AST 白名单校验并重新序列化，运行在零脚本 sandbox="" iframe 中，自动跟随 Paseo 主题变量。</p>
  </details>
</div>
`.trim(),
  },
};

export async function runDemoWidgets(paseo: PaseoApi, agentId: string) {
  const created: Array<{ widgetId: string; title: string; mode: "native" | "html" }> = [];
  const errors: string[] = [];

  for (const demo of [NATIVE_DEMO, HTML_DEMO]) {
    try {
      const res = await publishIntelligentUiWidget(paseo, agentId, demo);
      if (res.ok) {
        created.push({
          widgetId: res.widgetId,
          title: res.payload.title,
          mode: res.payload.mode,
        });
      } else {
        errors.push(`${demo.title}: ${res.error}`);
      }
    } catch (err) {
      errors.push(`${demo.title}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return { created, errors };
}
