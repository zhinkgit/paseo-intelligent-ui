import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import {
  type StateRecord,
  computeDerivedValues,
  computeNextStepperValue,
  formatScalar,
  interpolateTemplate,
  resolveNumericValue,
} from "../../shared/expr";
import type {
  NativeAction,
  NativeBlock,
  NativeControl,
  NativeTreeNode,
  NativeUiDocument,
} from "../../shared/schema";

const T = {
  bg0: "var(--ui-bg-primary, var(--background, #141417))",
  bg1: "var(--ui-bg-secondary, var(--card, #1c1c22))",
  bg2: "var(--ui-bg-tertiary, var(--muted, #26262f))",
  border: "var(--ui-border-primary, var(--border, rgba(128,128,140,0.28)))",
  fg: "var(--ui-text-primary, var(--foreground, #ececf1))",
  fgMuted: "var(--ui-text-secondary, var(--muted-foreground, #9a9aa6))",
  accent: "var(--ui-accent-primary, var(--primary, #3b82f6))",
  accentFg: "var(--ui-accent-foreground, #ffffff)",
  success: "var(--ui-status-success, #22c55e)",
  warning: "var(--ui-status-warning, #f59e0b)",
  danger: "var(--ui-status-danger, #ef4444)",
} as const;

function toneColor(tone?: "default" | "muted" | "accent" | "info" | "success" | "warning" | "danger"): string {
  switch (tone) {
    case "success":
      return T.success;
    case "warning":
      return T.warning;
    case "danger":
      return T.danger;
    case "accent":
    case "info":
      return T.accent;
    default:
      return T.accent;
  }
}

function renderGlyph(icon?: string): string | null {
  if (!icon) return null;
  const map: Record<string, string> = {
    Bot: "🤖",
    Cpu: "⚙️",
    Database: "🗄️",
    ShieldCheck: "🛡️",
    GitMerge: "🔀",
    Layers: "📚",
    Sparkles: "✨",
    Check: "✓",
    CheckCircle2: "✓",
    AlertTriangle: "⚠",
    XCircle: "✕",
    Info: "ℹ",
    Server: "🖥️",
    Globe: "🌐",
    Zap: "⚡",
  };
  return map[icon] ?? "◆";
}

export interface NativeDomRendererProps {
  doc: NativeUiDocument;
  state: StateRecord;
  onChange: (key: string, value: string | number | boolean) => void;
  onActionPress?: (payload: {
    action: NativeAction;
    state: StateRecord;
    computed: Record<string, number | string>;
  }) => void;
}

export function NativeDomRenderer({
  doc,
  state,
  onChange,
  onActionPress,
}: NativeDomRendererProps) {
  const computed = useMemo(
    () => computeDerivedValues(state, doc.computed),
    [state, doc.computed],
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {doc.blocks.map((block, index) => (
        <DomBlockView
          key={`${block.type}-${index}`}
          block={block}
          state={state}
          computed={computed}
          onChange={onChange}
        />
      ))}

      {doc.actions && doc.actions.length > 0 ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, paddingTop: 4 }}>
          {doc.actions.map((action) => {
            const isPrimary = action.variant !== "secondary";
            return (
              <button
                key={action.id}
                type="button"
                onClick={() => onActionPress?.({ action, state, computed })}
                style={{
                  padding: "8px 14px",
                  borderRadius: 8,
                  border: `1px solid ${isPrimary ? T.accent : T.border}`,
                  background: isPrimary ? T.accent : T.bg2,
                  color: isPrimary ? T.accentFg : T.fg,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                  minHeight: 36,
                }}
              >
                {action.label}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

interface DomBlockViewProps {
  block: NativeBlock;
  state: StateRecord;
  computed: Record<string, number | string>;
  onChange: (key: string, value: string | number | boolean) => void;
}

function DomBlockView({ block, state, computed, onChange }: DomBlockViewProps) {
  switch (block.type) {
    case "stack": {
      const isRow = block.direction === "row";
      return (
        <div
          style={{
            display: "flex",
            flexDirection: isRow ? "row" : "column",
            flexWrap: isRow ? "wrap" : "nowrap",
            gap: block.gap ?? 10,
          }}
        >
          {block.children.map((child, idx) => (
            <div
              key={`${child.type}-${idx}`}
              style={isRow ? { flex: "1 1 140px", minWidth: 120 } : undefined}
            >
              <DomBlockView block={child} state={state} computed={computed} onChange={onChange} />
            </div>
          ))}
        </div>
      );
    }

    case "text": {
      const text = interpolateTemplate(block.content, state, computed);
      const variant = block.variant ?? "body";
      const style: CSSProperties = {
        color: variant === "muted" ? T.fgMuted : T.fg,
        fontSize: variant === "title" ? 16 : variant === "subtitle" ? 14 : variant === "muted" ? 12 : 13,
        fontWeight: variant === "title" || variant === "subtitle" ? 600 : 400,
        lineHeight: 1.5,
        fontFamily: variant === "mono" ? "ui-monospace, SFMono-Regular, Menlo, monospace" : "inherit",
        whiteSpace: "pre-wrap",
        wordBreak: "break-word",
      };
      return <div style={style}>{text}</div>;
    }

    case "metric": {
      const valueText = interpolateTemplate(block.value, state, computed);
      const deltaText = block.delta ? interpolateTemplate(block.delta, state, computed) : undefined;
      const color = toneColor(block.tone);
      return (
        <div
          style={{
            padding: 12,
            borderRadius: 10,
            background: T.bg1,
            border: `1px solid ${T.border}`,
            display: "flex",
            flexDirection: "column",
            gap: 4,
          }}
        >
          <div style={{ color: T.fgMuted, fontSize: 11, fontWeight: 500 }}>{block.label}</div>
          <div
            style={{
              color: block.tone && block.tone !== "default" ? color : T.fg,
              fontSize: 20,
              fontWeight: 700,
              lineHeight: 1.2,
            }}
          >
            {valueText}
          </div>
          {deltaText ? (
            <div style={{ color, fontSize: 11, fontWeight: 500 }}>{deltaText}</div>
          ) : null}
        </div>
      );
    }

    case "table":
      return (
        <div
          style={{
            border: `1px solid ${T.border}`,
            borderRadius: 8,
            overflowX: "auto",
          }}
        >
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ background: T.bg2 }}>
                {block.columns.map((col, ci) => (
                  <th
                    key={ci}
                    style={{
                      textAlign: "left",
                      padding: "7px 10px",
                      color: T.fgMuted,
                      fontWeight: 600,
                      borderBottom: `1px solid ${T.border}`,
                    }}
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, ri) => (
                <tr
                  key={ri}
                  style={{
                    background: ri % 2 === 0 ? T.bg0 : T.bg1,
                    borderBottom: ri < block.rows.length - 1 ? `1px solid ${T.border}` : "none",
                  }}
                >
                  {block.columns.map((_, ci) => (
                    <td key={ci} style={{ padding: "7px 10px", color: T.fg }}>
                      {interpolateTemplate(row[ci] ?? "", state, computed)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );

    case "bar_chart": {
      const numericValues = block.items.map((item) =>
        Math.max(0, resolveNumericValue(item.value, state, computed)),
      );
      const computedMax = Math.max(1, ...numericValues);
      return (
        <div
          style={{
            padding: 12,
            borderRadius: 10,
            background: T.bg1,
            border: `1px solid ${T.border}`,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          {block.items.map((item, idx) => {
            const val = numericValues[idx];
            const denom = item.max && item.max > 0 ? item.max : computedMax;
            const pct = Math.min(100, Math.max(0, (val / denom) * 100));
            const display = item.displayValue
              ? interpolateTemplate(item.displayValue, state, computed)
              : formatScalar(val);
            return (
              <div key={`${item.label}-${idx}`} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12 }}>
                  <span style={{ color: T.fg, fontWeight: 500 }}>{item.label}</span>
                  <span style={{ color: T.fgMuted }}>{display}</span>
                </div>
                <div
                  style={{
                    height: 8,
                    borderRadius: 4,
                    background: T.bg2,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      height: "100%",
                      width: `${pct}%`,
                      borderRadius: 4,
                      background: toneColor(item.tone),
                      transition: "width 140ms ease",
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    case "tabs":
      return (
        <DomTabsView
          items={block.items}
          state={state}
          computed={computed}
          onChange={onChange}
        />
      );

    case "steps":
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {block.items.map((step, idx) => {
            const color =
              step.status === "done"
                ? T.success
                : step.status === "active"
                  ? T.accent
                  : step.status === "error"
                    ? T.danger
                    : T.fgMuted;
            const mark =
              step.status === "done"
                ? "✓"
                : step.status === "error"
                  ? "✕"
                  : step.status === "active"
                    ? "●"
                    : "○";
            return (
              <div
                key={`${step.title}-${idx}`}
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 10,
                  padding: "8px 10px",
                  borderRadius: 8,
                  background: T.bg1,
                  border: `1px solid ${step.status === "active" ? T.accent : T.border}`,
                }}
              >
                <span style={{ color, fontWeight: 700, fontSize: 13, lineHeight: 1.4 }}>{mark}</span>
                <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}>
                  <div style={{ color: T.fg, fontSize: 13, fontWeight: 600 }}>{step.title}</div>
                  {step.description ? (
                    <div style={{ color: T.fgMuted, fontSize: 12 }}>
                      {interpolateTemplate(step.description, state, computed)}
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      );

    case "controls":
      return (
        <div
          style={{
            padding: 12,
            borderRadius: 10,
            background: T.bg1,
            border: `1px solid ${T.border}`,
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          {block.items.map((control, idx) => (
            <DomControlRow
              key={`${control.bind}-${idx}`}
              control={control}
              state={state}
              onChange={onChange}
            />
          ))}
        </div>
      );

    case "flow":
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {block.layers.map((layer, layerIdx) => {
            const prevLayer = layerIdx > 0 ? block.layers[layerIdx - 1] : null;
            const connector =
              layer.connector ??
              (prevLayer && prevLayer.nodes.length > 1 && prevLayer.nodes.length === layer.nodes.length
                ? "parallel"
                : "single");
            const arrowCount =
              connector === "parallel"
                ? Math.max(layer.nodes.length, prevLayer?.nodes.length ?? 1)
                : 1;
            const isSingleNode = layer.nodes.length === 1;

            return (
              <div key={layerIdx} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {layerIdx > 0 && connector !== "none" ? (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: `repeat(${arrowCount}, minmax(0, 1fr))`,
                      gap: 8,
                      textAlign: "center",
                      color: T.fgMuted,
                      fontSize: 14,
                      lineHeight: 1,
                    }}
                  >
                    {Array.from({ length: arrowCount }).map((_, ai) => (
                      <div key={ai}>↓</div>
                    ))}
                  </div>
                ) : null}

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: `repeat(${layer.nodes.length}, minmax(0, 1fr))`,
                    gap: 8,
                  }}
                >
                  {layer.nodes.map((node, nodeIdx) => {
                    const isMutedBg = node.tone === "muted" || (isSingleNode && !node.tone);
                    const borderColor =
                      node.tone && node.tone !== "default" && node.tone !== "muted"
                        ? toneColor(node.tone)
                        : T.border;
                    const glyph = renderGlyph(node.icon);
                    return (
                      <div
                        key={nodeIdx}
                        style={{
                          padding: isSingleNode ? "13px 14px" : "10px 8px",
                          borderRadius: 12,
                          border: `1px solid ${borderColor}`,
                          background: isMutedBg ? T.bg1 : T.bg0,
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          justifyContent: "center",
                          textAlign: "center",
                          gap: 4,
                        }}
                      >
                        {glyph ? <div style={{ fontSize: 16, lineHeight: 1 }}>{glyph}</div> : null}
                        <div
                          style={{
                            color: T.fg,
                            fontSize: isSingleNode ? 15 : 13,
                            fontWeight: 700,
                            wordBreak: "break-word",
                          }}
                        >
                          {interpolateTemplate(node.title, state, computed)}
                        </div>
                        {node.subtitle ? (
                          <div style={{ color: T.fgMuted, fontSize: 12, lineHeight: 1.4 }}>
                            {interpolateTemplate(node.subtitle, state, computed)}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      );

    case "callout": {
      const color = toneColor(block.tone ?? "info");
      const glyph = renderGlyph(block.icon) ?? (block.tone === "success" ? "✓" : block.tone === "warning" ? "⚠" : block.tone === "danger" ? "✕" : "ℹ");
      return (
        <div
          style={{
            display: "flex",
            gap: 10,
            padding: 12,
            borderRadius: 10,
            background: T.bg1,
            border: `1px solid ${T.border}`,
            borderLeft: `3px solid ${color}`,
          }}
        >
          <span style={{ color, fontWeight: 700, fontSize: 14, lineHeight: 1.4 }}>{glyph}</span>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
            {block.title ? (
              <div style={{ color: T.fg, fontSize: 13, fontWeight: 700 }}>
                {interpolateTemplate(block.title, state, computed)}
              </div>
            ) : null}
            <div style={{ color: T.fg, fontSize: 12, lineHeight: 1.5 }}>
              {interpolateTemplate(block.content, state, computed)}
            </div>
          </div>
        </div>
      );
    }

    case "kv":
      return (
        <div
          style={{
            borderRadius: 10,
            border: `1px solid ${T.border}`,
            background: T.bg1,
            overflow: "hidden",
          }}
        >
          {block.items.map((item, idx) => {
            const color = toneColor(item.tone);
            return (
              <div
                key={`${item.label}-${idx}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  padding: "9px 12px",
                  borderBottom: idx < block.items.length - 1 ? `1px solid ${T.border}` : "none",
                }}
              >
                <span style={{ color: T.fgMuted, fontSize: 12 }}>{item.label}</span>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                  <span
                    style={{
                      color: item.tone && item.tone !== "default" ? color : T.fg,
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    {interpolateTemplate(item.value, state, computed)}
                  </span>
                  {item.badge ? (
                    <span
                      style={{
                        padding: "2px 6px",
                        borderRadius: 999,
                        background: T.bg2,
                        border: `1px solid ${T.border}`,
                        color,
                        fontSize: 10,
                        fontWeight: 600,
                      }}
                    >
                      {interpolateTemplate(item.badge, state, computed)}
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      );

    case "comparison":
      return (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: 10,
          }}
        >
          {block.items.map((item, idx) => (
            <div
              key={`${item.title}-${idx}`}
              style={{
                padding: 12,
                borderRadius: 12,
                background: T.bg1,
                border: `${item.highlight ? "1.5px" : "1px"} solid ${item.highlight ? T.accent : T.border}`,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                <div style={{ color: T.fg, fontSize: 14, fontWeight: 700 }}>
                  {interpolateTemplate(item.title, state, computed)}
                </div>
                {item.badge ? (
                  <span
                    style={{
                      padding: "2px 7px",
                      borderRadius: 999,
                      background: item.highlight ? T.accent : T.bg2,
                      color: item.highlight ? T.accentFg : T.fgMuted,
                      fontSize: 10,
                      fontWeight: 700,
                    }}
                  >
                    {interpolateTemplate(item.badge, state, computed)}
                  </span>
                ) : null}
              </div>

              {item.subtitle ? (
                <div style={{ color: T.fgMuted, fontSize: 12 }}>
                  {interpolateTemplate(item.subtitle, state, computed)}
                </div>
              ) : null}

              {item.pros && item.pros.length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {item.pros.map((pro, pi) => (
                    <div key={pi} style={{ display: "flex", gap: 6, fontSize: 12, color: T.fg }}>
                      <span style={{ color: T.success, fontWeight: 700 }}>✓</span>
                      <span>{interpolateTemplate(pro, state, computed)}</span>
                    </div>
                  ))}
                </div>
              ) : null}

              {item.cons && item.cons.length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {item.cons.map((con, ci) => (
                    <div key={ci} style={{ display: "flex", gap: 6, fontSize: 12, color: T.fgMuted }}>
                      <span style={{ color: T.danger, fontWeight: 700 }}>−</span>
                      <span>{interpolateTemplate(con, state, computed)}</span>
                    </div>
                  ))}
                </div>
              ) : null}

              {item.footer ? (
                <div
                  style={{
                    paddingTop: 6,
                    borderTop: `1px solid ${T.border}`,
                    color: T.fgMuted,
                    fontSize: 11,
                    fontWeight: 600,
                  }}
                >
                  {interpolateTemplate(item.footer, state, computed)}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      );

    case "accordion":
      return (
        <DomAccordionView
          items={block.items}
          state={state}
          computed={computed}
          onChange={onChange}
        />
      );

    case "walkthrough":
      return (
        <DomWalkthroughView steps={block.steps} state={state} computed={computed} />
      );

    case "checklist":
      return (
        <DomChecklistView
          title={block.title}
          items={block.items}
          state={state}
          computed={computed}
        />
      );

    case "tree":
      return <DomTreeView nodes={block.nodes} state={state} computed={computed} />;

    case "progress":
      return (
        <div
          style={{
            padding: 12,
            borderRadius: 10,
            background: T.bg1,
            border: `1px solid ${T.border}`,
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          {block.items.map((item, idx) => {
            const rawVal = Math.max(0, resolveNumericValue(item.value, state, computed));
            const maxVal = item.max && item.max > 0 ? item.max : 100;
            const pct = Math.min(100, Math.max(0, (rawVal / maxVal) * 100));
            const color = toneColor(item.tone);
            return (
              <div key={`${item.label}-${idx}`} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                  <span style={{ color: T.fg, fontSize: 12, fontWeight: 600 }}>
                    {interpolateTemplate(item.label, state, computed)}
                  </span>
                  <span style={{ color, fontSize: 13, fontWeight: 700 }}>
                    {formatScalar(rawVal)}
                    {item.unit ? ` ${item.unit}` : item.max ? ` / ${formatScalar(maxVal)}` : "%"}
                    {" "}({Math.round(pct)}%)
                  </span>
                </div>
                <div style={{ height: 10, borderRadius: 999, background: T.bg2, overflow: "hidden" }}>
                  <div
                    style={{
                      height: "100%",
                      width: `${pct}%`,
                      borderRadius: 999,
                      background: color,
                      transition: "width 140ms ease",
                    }}
                  />
                </div>
                {item.note ? (
                  <div style={{ color: T.fgMuted, fontSize: 11 }}>
                    {interpolateTemplate(item.note, state, computed)}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      );

    case "funnel": {
      const FUNNEL_PALETTE = [
        "#8fa0b5",
        "#7194b8",
        "#5381b0",
        "#3b6796",
        "#2d517a",
        "#244266",
        "#1d3554",
        "#172a42",
      ];
      const getFunnelColor = (tone: "default" | "success" | "warning" | "danger" | undefined, idx: number) => {
        if (tone === "success") return "#2b8a6d";
        if (tone === "warning") return "#b45309";
        if (tone === "danger") return "#b91c1c";
        return FUNNEL_PALETTE[idx % FUNNEL_PALETTE.length];
      };
      const isPyramid = block.variant === "pyramid";
      const total = block.stages.length;
      return (
        <div
          style={{
            padding: 14,
            borderRadius: 10,
            background: T.bg1,
            border: `1px solid ${T.border}`,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 6,
          }}
        >
          {block.stages.map((stage, idx) => {
            const frac = total <= 1 ? 0 : idx / (total - 1);
            const widthPct = isPyramid ? 52 + frac * 48 : 100 - frac * 48;
            const bg = getFunnelColor(stage.tone, idx);
            const labelText = interpolateTemplate(stage.label, state, computed);
            const valText =
              stage.value !== undefined
                ? typeof stage.value === "number"
                  ? formatScalar(stage.value)
                  : interpolateTemplate(stage.value, state, computed)
                : "";
            const subText = [
              stage.detail ? interpolateTemplate(stage.detail, state, computed) : "",
              valText,
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <div
                key={`${stage.label}-${idx}`}
                style={{
                  width: `${Math.round(widthPct)}%`,
                  minHeight: subText ? 56 : 42,
                  background: bg,
                  clipPath: isPyramid
                    ? "polygon(14px 0, calc(100% - 14px) 0, 100% 100%, 0 100%)"
                    : "polygon(0 0, 100% 0, calc(100% - 14px) 100%, 14px 100%)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "8px 20px",
                  boxSizing: "border-box",
                  textAlign: "center",
                  gap: 2,
                }}
              >
                <div style={{ color: "#ffffff", fontSize: 14, fontWeight: 700, lineHeight: 1.25 }}>
                  {labelText}
                </div>
                {subText ? (
                  <div style={{ color: "rgba(255,255,255,0.86)", fontSize: 11, lineHeight: 1.25 }}>
                    {subText}
                  </div>
                ) : null}
              </div>
            );
          })}
          {block.caption ? (
            <div style={{ marginTop: 6, color: T.fgMuted, fontSize: 12, textAlign: "center" }}>
              {interpolateTemplate(block.caption, state, computed)}
            </div>
          ) : null}
        </div>
      );
    }

    case "timeline":
      return (
        <div
          style={{
            padding: 12,
            borderRadius: 10,
            background: T.bg1,
            border: `1px solid ${T.border}`,
            display: "flex",
            flexDirection: "column",
          }}
        >
          {block.items.map((item, idx) => {
            const color = toneColor(item.tone);
            const isLast = idx === block.items.length - 1;
            return (
              <div key={`${item.time}-${item.title}-${idx}`} style={{ display: "flex", gap: 10 }}>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 16, flexShrink: 0 }}>
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 999,
                      background: color,
                      marginTop: 4,
                      flexShrink: 0,
                    }}
                  />
                  {!isLast ? (
                    <span
                      style={{
                        width: 2,
                        flex: 1,
                        minHeight: 20,
                        background: T.border,
                        margin: "3px 0",
                      }}
                    />
                  ) : null}
                </div>
                <div style={{ flex: 1, paddingBottom: isLast ? 2 : 12, display: "flex", flexDirection: "column", gap: 3 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span style={{ color, fontSize: 11, fontWeight: 700 }}>
                      {interpolateTemplate(item.time, state, computed)}
                    </span>
                    {item.badge ? (
                      <span
                        style={{
                          padding: "1px 6px",
                          borderRadius: 999,
                          background: T.bg2,
                          color: T.fgMuted,
                          fontSize: 10,
                          fontWeight: 600,
                        }}
                      >
                        {interpolateTemplate(item.badge, state, computed)}
                      </span>
                    ) : null}
                  </div>
                  <div style={{ color: T.fg, fontSize: 13, fontWeight: 600 }}>
                    {interpolateTemplate(item.title, state, computed)}
                  </div>
                  {item.detail ? (
                    <div style={{ color: T.fgMuted, fontSize: 12, lineHeight: 1.45 }}>
                      {interpolateTemplate(item.detail, state, computed)}
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      );

    case "quadrant":
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {block.yAxis ? (
            <div style={{ color: T.fgMuted, fontSize: 11, fontWeight: 600 }}>
              {interpolateTemplate(block.yAxis, state, computed)}
            </div>
          ) : null}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {block.items.map((cell, idx) => {
              const color = toneColor(cell.tone);
              return (
                <div
                  key={`${cell.title}-${idx}`}
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: T.bg1,
                    border: `1px solid ${T.border}`,
                    borderTop: `3px solid ${color}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <div style={{ color: T.fg, fontSize: 12, fontWeight: 700 }}>
                      {interpolateTemplate(cell.title, state, computed)}
                    </div>
                    {cell.badge ? (
                      <div style={{ color, fontSize: 10, fontWeight: 600 }}>
                        {interpolateTemplate(cell.badge, state, computed)}
                      </div>
                    ) : null}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    {cell.points.map((pt, pIdx) => (
                      <div key={`${pIdx}-${pt}`} style={{ color: T.fgMuted, fontSize: 11, lineHeight: 1.45 }}>
                        • {interpolateTemplate(pt, state, computed)}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          {block.xAxis ? (
            <div style={{ color: T.fgMuted, fontSize: 11, fontWeight: 600, textAlign: "right" }}>
              {interpolateTemplate(block.xAxis, state, computed)}
            </div>
          ) : null}
        </div>
      );

    case "distribution": {
      const SEG_COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#06b6d4", "#f97316", "#64748b"];
      const resolved = block.segments.map((seg, idx) => {
        const val = Math.max(0, resolveNumericValue(seg.value, state, computed));
        const color =
          seg.tone && seg.tone !== "default"
            ? toneColor(seg.tone)
            : SEG_COLORS[idx % SEG_COLORS.length];
        return { seg, val, color };
      });
      const sum = resolved.reduce((acc, item) => acc + item.val, 0);
      return (
        <div
          style={{
            padding: 12,
            borderRadius: 10,
            background: T.bg1,
            border: `1px solid ${T.border}`,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          {block.title ? (
            <div style={{ color: T.fg, fontSize: 13, fontWeight: 600 }}>
              {interpolateTemplate(block.title, state, computed)}
            </div>
          ) : null}
          <div
            style={{
              height: 14,
              borderRadius: 999,
              background: T.bg2,
              overflow: "hidden",
              display: "flex",
              gap: 2,
            }}
          >
            {resolved.map((item, idx) => {
              const pct = sum > 0 ? (item.val / sum) * 100 : 100 / resolved.length;
              if (pct <= 0) return null;
              return (
                <div
                  key={`seg-${idx}`}
                  style={{
                    flex: pct,
                    height: "100%",
                    background: item.color,
                  }}
                />
              );
            })}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {resolved.map((item, idx) => {
              const pct = sum > 0 ? (item.val / sum) * 100 : 0;
              return (
                <div
                  key={`leg-${item.seg.label}-${idx}`}
                  style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 7, flex: 1 }}>
                    <span
                      style={{
                        width: 9,
                        height: 9,
                        borderRadius: 999,
                        background: item.color,
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ color: T.fg, fontSize: 12, fontWeight: 600 }}>
                        {interpolateTemplate(item.seg.label, state, computed)}
                      </div>
                      {item.seg.note ? (
                        <div style={{ color: T.fgMuted, fontSize: 11 }}>
                          {interpolateTemplate(item.seg.note, state, computed)}
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <div style={{ color: T.fg, fontSize: 12, fontWeight: 700, whiteSpace: "nowrap" }}>
                    {formatScalar(item.val)}
                    {block.unit ? ` ${block.unit}` : ""} ({Math.round(pct * 10) / 10}%)
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }
  }
}

function DomWalkthroughView({
  steps,
  state,
  computed,
}: {
  steps: Array<{
    title: string;
    summary: string;
    detail?: string;
    badge?: string;
    tone?: "default" | "success" | "warning" | "danger";
  }>;
  state: StateRecord;
  computed: Record<string, number | string>;
}) {
  const [index, setIndex] = useState(0);
  const safeIndex = Math.min(steps.length - 1, Math.max(0, index));
  const current = steps[safeIndex];
  const color = toneColor(current?.tone);
  const pct = ((safeIndex + 1) / Math.max(1, steps.length)) * 100;

  return (
    <div
      style={{
        borderRadius: 12,
        border: `1px solid ${T.border}`,
        background: T.bg1,
        overflow: "hidden",
      }}
    >
      <div style={{ height: 4, background: T.bg2 }}>
        <div style={{ height: "100%", width: `${pct}%`, background: color, transition: "width 150ms ease" }} />
      </div>
      <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          {steps.map((s, i) => {
            const active = i === safeIndex;
            return (
              <button
                key={i}
                type="button"
                aria-label={`Step ${i + 1}: ${s.title}`}
                onClick={() => setIndex(i)}
                style={{
                  minWidth: 26,
                  height: 24,
                  padding: "0 8px",
                  borderRadius: 999,
                  border: `1px solid ${active ? color : T.border}`,
                  background: active ? color : T.bg2,
                  color: active ? T.accentFg : T.fgMuted,
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {i + 1}
              </button>
            );
          })}
          <span style={{ color: T.fgMuted, fontSize: 11, marginLeft: "auto" }}>
            第 {safeIndex + 1} / {steps.length} 步
          </span>
        </div>

        {current ? (
          <div
            style={{
              padding: 12,
              borderRadius: 10,
              background: T.bg0,
              border: `1px solid ${T.border}`,
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ color: T.fg, fontSize: 14, fontWeight: 700 }}>
                {interpolateTemplate(current.title, state, computed)}
              </span>
              {current.badge ? (
                <span
                  style={{
                    padding: "2px 7px",
                    borderRadius: 999,
                    background: T.bg2,
                    color,
                    fontSize: 10,
                    fontWeight: 700,
                  }}
                >
                  {interpolateTemplate(current.badge, state, computed)}
                </span>
              ) : null}
            </div>
            <div style={{ color: T.fg, fontSize: 13, lineHeight: 1.5 }}>
              {interpolateTemplate(current.summary, state, computed)}
            </div>
            {current.detail ? (
              <div style={{ color: T.fgMuted, fontSize: 12, lineHeight: 1.5 }}>
                {interpolateTemplate(current.detail, state, computed)}
              </div>
            ) : null}
          </div>
        ) : null}

        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
          <button
            type="button"
            disabled={safeIndex <= 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              border: `1px solid ${T.border}`,
              background: T.bg2,
              color: T.fg,
              fontSize: 12,
              fontWeight: 600,
              cursor: safeIndex <= 0 ? "default" : "pointer",
              opacity: safeIndex <= 0 ? 0.45 : 1,
            }}
          >
            ← 上一步
          </button>
          <button
            type="button"
            disabled={safeIndex >= steps.length - 1}
            onClick={() => setIndex((i) => Math.min(steps.length - 1, i + 1))}
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              border: `1px solid ${safeIndex >= steps.length - 1 ? T.border : color}`,
              background: safeIndex >= steps.length - 1 ? T.bg2 : color,
              color: safeIndex >= steps.length - 1 ? T.fgMuted : T.accentFg,
              fontSize: 12,
              fontWeight: 600,
              cursor: safeIndex >= steps.length - 1 ? "default" : "pointer",
              opacity: safeIndex >= steps.length - 1 ? 0.45 : 1,
            }}
          >
            下一步 →
          </button>
        </div>
      </div>
    </div>
  );
}

function DomChecklistView({
  title,
  items,
  state,
  computed,
}: {
  title?: string;
  items: Array<{ id: string; label: string; note?: string; checked?: boolean }>;
  state: StateRecord;
  computed: Record<string, number | string>;
}) {
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const item of items) {
      init[item.id] = item.checked === true;
    }
    return init;
  });

  const doneCount = items.filter((item) => checkedMap[item.id] === true).length;
  const pct = Math.round((doneCount / Math.max(1, items.length)) * 100);

  return (
    <div
      style={{
        padding: 12,
        borderRadius: 10,
        background: T.bg1,
        border: `1px solid ${T.border}`,
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span style={{ color: T.fg, fontSize: 13, fontWeight: 700 }}>
            {title ? interpolateTemplate(title, state, computed) : "检查清单"}
          </span>
          <span style={{ color: T.success, fontSize: 12, fontWeight: 700 }}>
            {doneCount} / {items.length} ({pct}%)
          </span>
        </div>
        <div style={{ height: 6, borderRadius: 3, background: T.bg2, overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${pct}%`, background: T.success, transition: "width 140ms ease" }} />
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {items.map((item) => {
          const isChecked = checkedMap[item.id] === true;
          return (
            <button
              key={item.id}
              type="button"
              role="checkbox"
              aria-checked={isChecked}
              onClick={() => setCheckedMap((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
              style={{
                width: "100%",
                display: "flex",
                alignItems: "flex-start",
                gap: 10,
                padding: 8,
                borderRadius: 8,
                background: T.bg0,
                border: `1px solid ${isChecked ? T.success : T.border}`,
                textAlign: "left",
                cursor: "pointer",
              }}
            >
              <span
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 4,
                  marginTop: 1,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  border: `1px solid ${isChecked ? T.success : T.border}`,
                  background: isChecked ? T.success : T.bg2,
                  color: T.accentFg,
                  fontSize: 11,
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                {isChecked ? "✓" : ""}
              </span>
              <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}>
                <span
                  style={{
                    color: isChecked ? T.fgMuted : T.fg,
                    fontSize: 12,
                    fontWeight: 600,
                    textDecoration: isChecked ? "line-through" : "none",
                  }}
                >
                  {interpolateTemplate(item.label, state, computed)}
                </span>
                {item.note ? (
                  <span style={{ color: T.fgMuted, fontSize: 11 }}>
                    {interpolateTemplate(item.note, state, computed)}
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function DomTreeView({
  nodes,
  state,
  computed,
}: {
  nodes: NativeTreeNode[];
  state: StateRecord;
  computed: Record<string, number | string>;
}) {
  const [openMap, setOpenMap] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    const walk = (list: NativeTreeNode[], depth: number) => {
      for (const n of list) {
        if (n.children && n.children.length > 0) {
          init[n.id] = n.defaultOpen ?? depth === 0;
          walk(n.children, depth + 1);
        }
      }
    };
    walk(nodes, 0);
    return init;
  });

  const renderNodes = (list: NativeTreeNode[], depth: number) =>
    list.map((node) => {
      const hasChildren = Boolean(node.children && node.children.length > 0);
      const isOpen = openMap[node.id] === true;
      return (
        <div key={node.id} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <button
            type="button"
            disabled={!hasChildren}
            onClick={() => {
              if (!hasChildren) return;
              setOpenMap((prev) => ({ ...prev, [node.id]: !prev[node.id] }));
            }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "5px 8px",
              marginLeft: depth * 16,
              borderRadius: 6,
              border: "none",
              borderLeft: depth > 0 ? `1px solid ${T.border}` : "none",
              background: depth === 0 ? T.bg0 : "transparent",
              textAlign: "left",
              cursor: hasChildren ? "pointer" : "default",
            }}
          >
            <span style={{ color: T.fgMuted, fontSize: 11, width: 12, textAlign: "center" }}>
              {hasChildren ? (isOpen ? "▾" : "▸") : "•"}
            </span>
            <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 1 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span style={{ color: T.fg, fontSize: 12, fontWeight: hasChildren ? 600 : 400 }}>
                  {interpolateTemplate(node.label, state, computed)}
                </span>
                {node.badge ? (
                  <span
                    style={{
                      padding: "1px 6px",
                      borderRadius: 999,
                      background: T.bg2,
                      color: T.accent,
                      fontSize: 10,
                      fontWeight: 600,
                    }}
                  >
                    {interpolateTemplate(node.badge, state, computed)}
                  </span>
                ) : null}
              </span>
              {node.note ? (
                <span style={{ color: T.fgMuted, fontSize: 11 }}>
                  {interpolateTemplate(node.note, state, computed)}
                </span>
              ) : null}
            </span>
          </button>
          {hasChildren && isOpen && node.children ? renderNodes(node.children, depth + 1) : null}
        </div>
      );
    });

  return (
    <div
      style={{
        padding: 10,
        borderRadius: 10,
        background: T.bg1,
        border: `1px solid ${T.border}`,
        display: "flex",
        flexDirection: "column",
        gap: 4,
      }}
    >
      {renderNodes(nodes, 0)}
    </div>
  );
}

function DomTabsView({
  items,
  state,
  computed,
  onChange,
}: {
  items: Array<{ id: string; label: string; children: NativeBlock[] }>;
  state: StateRecord;
  computed: Record<string, number | string>;
  onChange: (key: string, value: string | number | boolean) => void;
}) {
  const [activeId, setActiveId] = useState(items[0]?.id ?? "");
  const active = items.find((t) => t.id === activeId) ?? items[0];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {items.map((tab) => {
          const selected = tab.id === active?.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveId(tab.id)}
              style={{
                padding: "6px 10px",
                borderRadius: 6,
                border: `1px solid ${selected ? T.accent : T.border}`,
                background: selected ? T.accent : T.bg2,
                color: selected ? T.accentFg : T.fg,
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {active ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {active.children.map((child, idx) => (
            <DomBlockView
              key={`${active.id}-${child.type}-${idx}`}
              block={child}
              state={state}
              computed={computed}
              onChange={onChange}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function DomAccordionView({
  items,
  state,
  computed,
  onChange,
}: {
  items: Array<{
    id: string;
    title: string;
    badge?: string;
    defaultOpen?: boolean;
    children: NativeBlock[];
  }>;
  state: StateRecord;
  computed: Record<string, number | string>;
  onChange: (key: string, value: string | number | boolean) => void;
}) {
  const [openIds, setOpenIds] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const item of items) {
      if (item.defaultOpen) init[item.id] = true;
    }
    return init;
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {items.map((item) => {
        const isOpen = openIds[item.id] === true;
        return (
          <div
            key={item.id}
            style={{
              borderRadius: 10,
              border: `1px solid ${T.border}`,
              background: T.bg1,
              overflow: "hidden",
            }}
          >
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
              style={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                padding: "10px 12px",
                background: "transparent",
                border: "none",
                color: T.fg,
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
                textAlign: "left",
              }}
            >
              <span>
                <span style={{ color: T.fgMuted, marginRight: 8 }}>{isOpen ? "▾" : "▸"}</span>
                {interpolateTemplate(item.title, state, computed)}
              </span>
              {item.badge ? (
                <span
                  style={{
                    padding: "2px 7px",
                    borderRadius: 999,
                    background: T.bg2,
                    color: T.fgMuted,
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                >
                  {interpolateTemplate(item.badge, state, computed)}
                </span>
              ) : null}
            </button>
            {isOpen ? (
              <div
                style={{
                  padding: 12,
                  borderTop: `1px solid ${T.border}`,
                  background: T.bg0,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                {item.children.map((child, idx) => (
                  <DomBlockView
                    key={`${item.id}-${child.type}-${idx}`}
                    block={child}
                    state={state}
                    computed={computed}
                    onChange={onChange}
                  />
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function DomControlRow({
  control,
  state,
  onChange,
}: {
  control: NativeControl;
  state: StateRecord;
  onChange: (key: string, value: string | number | boolean) => void;
}) {
  switch (control.kind) {
    case "stepper": {
      const current = typeof state[control.bind] === "number" ? (state[control.bind] as number) : control.min;
      const pct = Math.min(100, Math.max(0, ((current - control.min) / (control.max - control.min)) * 100));
      const stepDelta = (delta: number) => {
        const next = computeNextStepperValue(current, delta, control.min, control.max, control.step);
        onChange(control.bind, next);
      };
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span style={{ color: T.fg, fontSize: 12, fontWeight: 500 }}>{control.label}</span>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button
                type="button"
                aria-label={`Decrease ${control.label}`}
                onClick={() => stepDelta(-1)}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 6,
                  border: `1px solid ${T.border}`,
                  background: T.bg2,
                  color: T.fg,
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                −
              </button>
              <span
                style={{
                  color: T.fg,
                  fontSize: 12,
                  fontWeight: 600,
                  minWidth: 64,
                  textAlign: "center",
                }}
              >
                {formatScalar(current)}
                {control.unit ? ` ${control.unit}` : ""}
              </span>
              <button
                type="button"
                aria-label={`Increase ${control.label}`}
                onClick={() => stepDelta(1)}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 6,
                  border: `1px solid ${T.border}`,
                  background: T.bg2,
                  color: T.fg,
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                +
              </button>
            </div>
          </div>
          <div style={{ height: 6, borderRadius: 3, background: T.bg2, overflow: "hidden" }}>
            <div
              style={{
                height: "100%",
                width: `${pct}%`,
                background: T.accent,
                borderRadius: 3,
                transition: "width 120ms ease",
              }}
            />
          </div>
        </div>
      );
    }

    case "toggle": {
      const value = state[control.bind] === true;
      return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span style={{ color: T.fg, fontSize: 12, fontWeight: 500 }}>{control.label}</span>
          <button
            type="button"
            role="switch"
            aria-checked={value}
            onClick={() => onChange(control.bind, !value)}
            style={{
              padding: "5px 12px",
              borderRadius: 999,
              border: `1px solid ${value ? T.accent : T.border}`,
              background: value ? T.accent : T.bg2,
              color: value ? T.accentFg : T.fgMuted,
              fontSize: 11,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {value ? "已开启" : "已关闭"}
          </button>
        </div>
      );
    }

    case "select": {
      const current = typeof state[control.bind] === "string" ? (state[control.bind] as string) : "";
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={{ color: T.fg, fontSize: 12, fontWeight: 500 }}>{control.label}</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {control.options.map((opt) => {
              const selected = current === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChange(control.bind, opt.value)}
                  style={{
                    padding: "6px 10px",
                    borderRadius: 6,
                    border: `1px solid ${selected ? T.accent : T.border}`,
                    background: selected ? T.accent : T.bg2,
                    color: selected ? T.accentFg : T.fg,
                    fontSize: 12,
                    fontWeight: selected ? 600 : 400,
                    cursor: "pointer",
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    case "text_input": {
      const current = typeof state[control.bind] === "string" ? (state[control.bind] as string) : "";
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={{ color: T.fg, fontSize: 12, fontWeight: 500 }}>{control.label}</span>
          <input
            type="text"
            value={current}
            placeholder={control.placeholder}
            maxLength={200}
            onChange={(e) => onChange(control.bind, e.target.value.slice(0, 200))}
            style={{
              width: "100%",
              padding: "8px 10px",
              borderRadius: 6,
              border: `1px solid ${T.border}`,
              background: T.bg0,
              color: T.fg,
              fontSize: 12,
            }}
          />
        </div>
      );
    }
  }
}
