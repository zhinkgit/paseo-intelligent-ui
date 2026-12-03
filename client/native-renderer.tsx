import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, TextInput } from "@getpaseo/plugin/client/ui";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  type StateRecord,
  computeDerivedValues,
  computeNextStepperValue,
  formatScalar,
  interpolateTemplate,
  resolveNumericValue,
} from "../shared/expr";
import type {
  NativeAction,
  NativeBlock,
  NativeControl,
  NativeTreeNode,
  NativeUiDocument,
} from "../shared/schema";
import { updateWidgetStateKey, useWidgetState } from "./store";

export interface NativeRendererProps {
  scopeKey: string;
  doc: NativeUiDocument;
  theme: PluginTheme;
  compact: boolean;
  onActionPress?: (payload: {
    action: NativeAction;
    state: StateRecord;
    computed: Record<string, number | string>;
  }) => void;
}

function getToneColor(
  tone: "default" | "success" | "warning" | "danger" | undefined,
  theme: PluginTheme,
): string {
  switch (tone) {
    case "success":
      return theme.colors.statusSuccess;
    case "warning":
      return theme.colors.statusWarning;
    case "danger":
      return theme.colors.statusDanger;
    default:
      return theme.colors.accent;
  }
}

export function NativeRenderer({
  scopeKey,
  doc,
  theme,
  compact,
  onActionPress,
}: NativeRendererProps) {
  const state = useWidgetState(scopeKey, doc.state);
  const computed = useMemo(
    () => computeDerivedValues(state, doc.computed),
    [state, doc.computed],
  );

  const setKey = (key: string, value: string | number | boolean) => {
    updateWidgetStateKey(scopeKey, doc.state, key, value);
  };

  return (
    <View style={{ gap: compact ? 10 : 12 }}>
      {doc.blocks.map((block, index) => (
        <BlockView
          key={`${block.type}-${index}`}
          block={block}
          state={state}
          computed={computed}
          theme={theme}
          compact={compact}
          onChange={setKey}
        />
      ))}

      {doc.actions && doc.actions.length > 0 ? (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 8,
            paddingTop: 4,
          }}
        >
          {doc.actions.map((action) => {
            const isPrimary = action.variant !== "secondary";
            return (
              <Pressable
                key={action.id}
                accessibilityRole="button"
                accessibilityLabel={action.label}
                onPress={() => onActionPress?.({ action, state, computed })}
                style={({ pressed }) => ({
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: isPrimary ? theme.colors.accent : theme.colors.border,
                  backgroundColor: isPrimary ? theme.colors.accent : theme.colors.surface2,
                  opacity: pressed ? 0.8 : 1,
                })}
              >
                <Text
                  style={{
                    color: isPrimary ? theme.colors.accentForeground : theme.colors.foreground,
                    fontSize: 13,
                    fontWeight: "600",
                  }}
                >
                  {action.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

interface BlockViewProps {
  block: NativeBlock;
  state: StateRecord;
  computed: Record<string, number | string>;
  theme: PluginTheme;
  compact: boolean;
  onChange: (key: string, value: string | number | boolean) => void;
}

function BlockView({ block, state, computed, theme, compact, onChange }: BlockViewProps) {
  switch (block.type) {
    case "stack": {
      const isRow = block.direction === "row";
      return (
        <View
          style={{
            flexDirection: isRow ? "row" : "column",
            flexWrap: isRow ? "wrap" : "nowrap",
            gap: block.gap ?? (compact ? 8 : 10),
          }}
        >
          {block.children.map((child, idx) => (
            <View
              key={`${child.type}-${idx}`}
              style={isRow ? { flexGrow: 1, flexBasis: compact ? 130 : 150, minWidth: 120 } : undefined}
            >
              <BlockView
                block={child}
                state={state}
                computed={computed}
                theme={theme}
                compact={compact}
                onChange={onChange}
              />
            </View>
          ))}
        </View>
      );
    }

    case "text": {
      const text = interpolateTemplate(block.content, state, computed);
      const variant = block.variant ?? "body";
      const fontSize =
        variant === "title" ? 16 : variant === "subtitle" ? 14 : variant === "muted" ? 12 : 13;
      const fontWeight = variant === "title" || variant === "subtitle" ? "600" : "400";
      const color =
        variant === "muted" ? theme.colors.foregroundMuted : theme.colors.foreground;
      return (
        <Text
          selectable
          style={{
            color,
            fontSize,
            fontWeight,
            lineHeight: fontSize * 1.45,
            fontFamily: variant === "mono" ? "monospace" : undefined,
          }}
        >
          {text}
        </Text>
      );
    }

    case "metric": {
      const valueText = interpolateTemplate(block.value, state, computed);
      const deltaText = block.delta ? interpolateTemplate(block.delta, state, computed) : undefined;
      const toneColor = getToneColor(block.tone, theme);
      return (
        <View
          style={{
            padding: compact ? 10 : 12,
            borderRadius: 10,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
            gap: 4,
          }}
        >
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "500" }}>
            {block.label}
          </Text>
          <Text
            selectable
            style={{
              color: block.tone && block.tone !== "default" ? toneColor : theme.colors.foreground,
              fontSize: compact ? 18 : 20,
              fontWeight: "700",
            }}
          >
            {valueText}
          </Text>
          {deltaText ? (
            <Text style={{ color: toneColor, fontSize: 11, fontWeight: "500" }}>{deltaText}</Text>
          ) : null}
        </View>
      );
    }

    case "table": {
      return (
        <View
          style={{
            borderWidth: 1,
            borderColor: theme.colors.border,
            borderRadius: 8,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              flexDirection: "row",
              backgroundColor: theme.colors.surface2,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.border,
            }}
          >
            {block.columns.map((col, ci) => (
              <View key={ci} style={{ flex: 1, paddingHorizontal: 8, paddingVertical: 6 }}>
                <Text
                  style={{
                    color: theme.colors.foregroundMuted,
                    fontSize: 12,
                    fontWeight: "600",
                  }}
                >
                  {col}
                </Text>
              </View>
            ))}
          </View>
          {block.rows.map((row, ri) => (
            <View
              key={ri}
              style={{
                flexDirection: "row",
                backgroundColor: ri % 2 === 0 ? theme.colors.surface0 : theme.colors.surface1,
                borderBottomWidth: ri < block.rows.length - 1 ? 1 : 0,
                borderBottomColor: theme.colors.border,
              }}
            >
              {block.columns.map((_, ci) => {
                const rawCell = row[ci] ?? "";
                return (
                  <View key={ci} style={{ flex: 1, paddingHorizontal: 8, paddingVertical: 6 }}>
                    <Text selectable style={{ color: theme.colors.foreground, fontSize: 12 }}>
                      {interpolateTemplate(rawCell, state, computed)}
                    </Text>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      );
    }

    case "bar_chart": {
      const numericValues = block.items.map((item) =>
        Math.max(0, resolveNumericValue(item.value, state, computed)),
      );
      const computedMax = Math.max(1, ...numericValues);
      return (
        <View
          style={{
            padding: compact ? 10 : 12,
            borderRadius: 10,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
            gap: 10,
          }}
        >
          {block.items.map((item, idx) => {
            const val = numericValues[idx];
            const denom = item.max && item.max > 0 ? item.max : computedMax;
            const pct = Math.min(100, Math.max(0, (val / denom) * 100));
            const labelVal = item.displayValue
              ? interpolateTemplate(item.displayValue, state, computed)
              : formatScalar(val);
            const barColor = getToneColor(item.tone, theme);
            return (
              <View key={`${item.label}-${idx}`} style={{ gap: 4 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                  <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "500" }}>
                    {item.label}
                  </Text>
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
                    {labelVal}
                  </Text>
                </View>
                <View
                  style={{
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: theme.colors.surface2,
                    overflow: "hidden",
                  }}
                >
                  <View
                    style={{
                      height: "100%",
                      width: `${pct}%`,
                      borderRadius: 4,
                      backgroundColor: barColor,
                    }}
                  />
                </View>
              </View>
            );
          })}
        </View>
      );
    }

    case "tabs":
      return (
        <TabsBlockView
          items={block.items}
          state={state}
          computed={computed}
          theme={theme}
          compact={compact}
          onChange={onChange}
        />
      );

    case "steps":
      return (
        <View style={{ gap: 8 }}>
          {block.items.map((step, idx) => {
            const dotColor =
              step.status === "done"
                ? theme.colors.statusSuccess
                : step.status === "active"
                  ? theme.colors.accent
                  : step.status === "error"
                    ? theme.colors.statusDanger
                    : theme.colors.border;
            const iconName =
              step.status === "done"
                ? "Check"
                : step.status === "error"
                  ? "X"
                  : step.status === "active"
                    ? "CircleDot"
                    : "Circle";
            return (
              <View
                key={`${step.title}-${idx}`}
                style={{
                  flexDirection: "row",
                  alignItems: "flex-start",
                  gap: 10,
                  padding: 8,
                  borderRadius: 8,
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor:
                    step.status === "active" ? theme.colors.accent : theme.colors.border,
                }}
              >
                <View style={{ paddingTop: 2 }}>
                  <Icon name={iconName} size={14} color={dotColor} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>
                    {step.title}
                  </Text>
                  {step.description ? (
                    <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
                      {interpolateTemplate(step.description, state, computed)}
                    </Text>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      );

    case "controls":
      return (
        <View
          style={{
            padding: compact ? 10 : 12,
            borderRadius: 10,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
            gap: 12,
          }}
        >
          {block.items.map((control, idx) => (
            <ControlRow
              key={`${control.bind}-${idx}`}
              control={control}
              state={state}
              theme={theme}
              onChange={onChange}
            />
          ))}
        </View>
      );

    case "flow":
      return (
        <View style={{ gap: 6 }}>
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
              <View key={layerIdx} style={{ gap: 6 }}>
                {layerIdx > 0 && connector !== "none" ? (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {Array.from({ length: arrowCount }).map((_, ai) => (
                      <View key={ai} style={{ flex: 1, alignItems: "center", paddingVertical: 1 }}>
                        <Icon name="ArrowDown" size={14} color={theme.colors.foregroundMuted} />
                      </View>
                    ))}
                  </View>
                ) : null}

                <View style={{ flexDirection: "row", gap: 8 }}>
                  {layer.nodes.map((node, nodeIdx) => {
                    const isMutedBg = node.tone === "muted" || (isSingleNode && !node.tone);
                    const accentColor =
                      node.tone === "accent"
                        ? theme.colors.accent
                        : node.tone === "success"
                          ? theme.colors.statusSuccess
                          : node.tone === "warning"
                            ? theme.colors.statusWarning
                            : node.tone === "danger"
                              ? theme.colors.statusDanger
                              : theme.colors.border;

                    return (
                      <View
                        key={nodeIdx}
                        style={{
                          flex: 1,
                          paddingHorizontal: isSingleNode ? 14 : compact ? 8 : 10,
                          paddingVertical: isSingleNode ? 13 : 10,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: accentColor,
                          backgroundColor: isMutedBg ? theme.colors.surface1 : theme.colors.surface0,
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 4,
                        }}
                      >
                        {node.icon ? (
                          <Icon
                            name={node.icon}
                            size={compact ? 16 : 18}
                            color={
                              node.tone && node.tone !== "default" && node.tone !== "muted"
                                ? accentColor
                                : theme.colors.foreground
                            }
                          />
                        ) : null}
                        <Text
                          selectable
                          style={{
                            color: theme.colors.foreground,
                            fontSize: isSingleNode ? (compact ? 14 : 15) : compact ? 12 : 13,
                            fontWeight: "700",
                            textAlign: "center",
                          }}
                        >
                          {interpolateTemplate(node.title, state, computed)}
                        </Text>
                        {node.subtitle ? (
                          <Text
                            selectable
                            style={{
                              color: theme.colors.foregroundMuted,
                              fontSize: compact ? 11 : 12,
                              textAlign: "center",
                              lineHeight: compact ? 15 : 17,
                            }}
                          >
                            {interpolateTemplate(node.subtitle, state, computed)}
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>
      );

    case "callout": {
      const toneColor =
        block.tone === "success"
          ? theme.colors.statusSuccess
          : block.tone === "warning"
            ? theme.colors.statusWarning
            : block.tone === "danger"
              ? theme.colors.statusDanger
              : theme.colors.accent;
      const defaultIcon =
        block.tone === "success"
          ? "CheckCircle2"
          : block.tone === "warning"
            ? "AlertTriangle"
            : block.tone === "danger"
              ? "XCircle"
              : "Info";
      return (
        <View
          style={{
            flexDirection: "row",
            gap: 10,
            padding: compact ? 10 : 12,
            borderRadius: 10,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
            borderLeftWidth: 3,
            borderLeftColor: toneColor,
          }}
        >
          <View style={{ paddingTop: 1 }}>
            <Icon name={block.icon ?? defaultIcon} size={16} color={toneColor} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            {block.title ? (
              <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "700" }}>
                {interpolateTemplate(block.title, state, computed)}
              </Text>
            ) : null}
            <Text selectable style={{ color: theme.colors.foreground, fontSize: 12, lineHeight: 18 }}>
              {interpolateTemplate(block.content, state, computed)}
            </Text>
          </View>
        </View>
      );
    }

    case "kv":
      return (
        <View
          style={{
            borderRadius: 10,
            borderWidth: 1,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface1,
            overflow: "hidden",
          }}
        >
          {block.items.map((item, idx) => {
            const toneColor = getToneColor(item.tone, theme);
            return (
              <View
                key={`${item.label}-${idx}`}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  paddingHorizontal: 12,
                  paddingVertical: 9,
                  borderBottomWidth: idx < block.items.length - 1 ? 1 : 0,
                  borderBottomColor: theme.colors.border,
                }}
              >
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, flexShrink: 1 }}>
                  {item.label}
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 }}>
                  <Text
                    selectable
                    style={{
                      color:
                        item.tone && item.tone !== "default" ? toneColor : theme.colors.foreground,
                      fontSize: 12,
                      fontWeight: "600",
                      textAlign: "right",
                    }}
                  >
                    {interpolateTemplate(item.value, state, computed)}
                  </Text>
                  {item.badge ? (
                    <View
                      style={{
                        paddingHorizontal: 6,
                        paddingVertical: 2,
                        borderRadius: 999,
                        backgroundColor: theme.colors.surface2,
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                      }}
                    >
                      <Text style={{ color: toneColor, fontSize: 10, fontWeight: "600" }}>
                        {interpolateTemplate(item.badge, state, computed)}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      );

    case "comparison":
      return (
        <View
          style={{
            flexDirection: compact ? "column" : "row",
            flexWrap: compact ? "nowrap" : "wrap",
            gap: 10,
          }}
        >
          {block.items.map((item, idx) => (
            <View
              key={`${item.title}-${idx}`}
              style={{
                flexGrow: compact ? 0 : 1,
                flexBasis: compact ? undefined : 200,
                padding: 12,
                borderRadius: 12,
                backgroundColor: theme.colors.surface1,
                borderWidth: item.highlight ? 1.5 : 1,
                borderColor: item.highlight ? theme.colors.accent : theme.colors.border,
                gap: 8,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                <Text style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "700", flex: 1 }}>
                  {interpolateTemplate(item.title, state, computed)}
                </Text>
                {item.badge ? (
                  <View
                    style={{
                      paddingHorizontal: 7,
                      paddingVertical: 2,
                      borderRadius: 999,
                      backgroundColor: item.highlight ? theme.colors.accent : theme.colors.surface2,
                    }}
                  >
                    <Text
                      style={{
                        color: item.highlight
                          ? theme.colors.accentForeground
                          : theme.colors.foregroundMuted,
                        fontSize: 10,
                        fontWeight: "700",
                      }}
                    >
                      {interpolateTemplate(item.badge, state, computed)}
                    </Text>
                  </View>
                ) : null}
              </View>

              {item.subtitle ? (
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
                  {interpolateTemplate(item.subtitle, state, computed)}
                </Text>
              ) : null}

              {item.pros && item.pros.length > 0 ? (
                <View style={{ gap: 4 }}>
                  {item.pros.map((pro, pi) => (
                    <View key={pi} style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
                      <View style={{ paddingTop: 2 }}>
                        <Icon name="Check" size={12} color={theme.colors.statusSuccess} />
                      </View>
                      <Text selectable style={{ flex: 1, color: theme.colors.foreground, fontSize: 12 }}>
                        {interpolateTemplate(pro, state, computed)}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {item.cons && item.cons.length > 0 ? (
                <View style={{ gap: 4 }}>
                  {item.cons.map((con, ci) => (
                    <View key={ci} style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
                      <View style={{ paddingTop: 2 }}>
                        <Icon name="Minus" size={12} color={theme.colors.statusDanger} />
                      </View>
                      <Text selectable style={{ flex: 1, color: theme.colors.foregroundMuted, fontSize: 12 }}>
                        {interpolateTemplate(con, state, computed)}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {item.footer ? (
                <View
                  style={{
                    paddingTop: 6,
                    borderTopWidth: 1,
                    borderTopColor: theme.colors.border,
                  }}
                >
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "600" }}>
                    {interpolateTemplate(item.footer, state, computed)}
                  </Text>
                </View>
              ) : null}
            </View>
          ))}
        </View>
      );

    case "accordion":
      return (
        <AccordionBlockView
          items={block.items}
          state={state}
          computed={computed}
          theme={theme}
          compact={compact}
          onChange={onChange}
        />
      );

    case "walkthrough":
      return (
        <WalkthroughBlockView
          steps={block.steps}
          state={state}
          computed={computed}
          theme={theme}
          compact={compact}
        />
      );

    case "checklist":
      return (
        <ChecklistBlockView
          title={block.title}
          items={block.items}
          state={state}
          computed={computed}
          theme={theme}
          compact={compact}
        />
      );

    case "tree":
      return (
        <TreeBlockView
          nodes={block.nodes}
          state={state}
          computed={computed}
          theme={theme}
          compact={compact}
        />
      );

    case "progress":
      return (
        <View
          style={{
            padding: compact ? 10 : 12,
            borderRadius: 10,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
            gap: 12,
          }}
        >
          {block.items.map((item, idx) => {
            const rawVal = Math.max(0, resolveNumericValue(item.value, state, computed));
            const maxVal = item.max && item.max > 0 ? item.max : 100;
            const pct = Math.min(100, Math.max(0, (rawVal / maxVal) * 100));
            const color = getToneColor(item.tone, theme);
            return (
              <View key={`${item.label}-${idx}`} style={{ gap: 5 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                  <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "600", flex: 1 }}>
                    {interpolateTemplate(item.label, state, computed)}
                  </Text>
                  <Text style={{ color, fontSize: 13, fontWeight: "700" }}>
                    {formatScalar(rawVal)}
                    {item.unit ? ` ${item.unit}` : item.max ? ` / ${formatScalar(maxVal)}` : "%"}
                    {" "}({Math.round(pct)}%)
                  </Text>
                </View>
                <View
                  style={{
                    height: 10,
                    borderRadius: 999,
                    backgroundColor: theme.colors.surface2,
                    overflow: "hidden",
                  }}
                >
                  <View
                    style={{
                      height: "100%",
                      width: `${pct}%`,
                      borderRadius: 999,
                      backgroundColor: color,
                    }}
                  />
                </View>
                {item.note ? (
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                    {interpolateTemplate(item.note, state, computed)}
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>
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
      const slope = compact ? 10 : 14;
      return (
        <View
          style={{
            padding: compact ? 10 : 14,
            borderRadius: 10,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
            alignItems: "center",
            gap: 6,
          }}
        >
          {block.stages.map((stage, idx) => {
            const frac = total <= 1 ? 0 : idx / (total - 1);
            const widthPct = isPyramid ? 52 + frac * 48 : 100 - frac * 48;
            const bg = getFunnelColor(stage.tone, idx);
            const hasSub = Boolean(stage.detail || stage.value !== undefined);
            const rowH = hasSub ? 56 : 42;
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
              <View
                key={`${stage.label}-${idx}`}
                style={{
                  width: `${Math.round(widthPct)}%`,
                  height: rowH,
                  flexDirection: "row",
                  alignItems: "stretch",
                }}
              >
                <View
                  style={
                    isPyramid
                      ? {
                          width: 0,
                          height: 0,
                          borderBottomWidth: rowH,
                          borderLeftWidth: slope,
                          borderBottomColor: bg,
                          borderLeftColor: "transparent",
                        }
                      : {
                          width: 0,
                          height: 0,
                          borderTopWidth: rowH,
                          borderLeftWidth: slope,
                          borderTopColor: bg,
                          borderLeftColor: "transparent",
                        }
                  }
                />
                <View
                  style={{
                    flex: 1,
                    height: rowH,
                    backgroundColor: bg,
                    alignItems: "center",
                    justifyContent: "center",
                    paddingHorizontal: 6,
                    gap: 2,
                  }}
                >
                  <Text
                    numberOfLines={1}
                    ellipsizeMode="tail"
                    style={{
                      color: "#ffffff",
                      fontSize: compact ? 13 : 14,
                      fontWeight: "700",
                      textAlign: "center",
                    }}
                  >
                    {labelText}
                  </Text>
                  {subText ? (
                    <Text
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      style={{
                        color: "rgba(255,255,255,0.86)",
                        fontSize: 11,
                        textAlign: "center",
                      }}
                    >
                      {subText}
                    </Text>
                  ) : null}
                </View>
                <View
                  style={
                    isPyramid
                      ? {
                          width: 0,
                          height: 0,
                          borderBottomWidth: rowH,
                          borderRightWidth: slope,
                          borderBottomColor: bg,
                          borderRightColor: "transparent",
                        }
                      : {
                          width: 0,
                          height: 0,
                          borderTopWidth: rowH,
                          borderRightWidth: slope,
                          borderTopColor: bg,
                          borderRightColor: "transparent",
                        }
                  }
                />
              </View>
            );
          })}
          {block.caption ? (
            <Text
              style={{
                marginTop: 6,
                color: theme.colors.foregroundMuted,
                fontSize: 12,
                textAlign: "center",
              }}
            >
              {interpolateTemplate(block.caption, state, computed)}
            </Text>
          ) : null}
        </View>
      );
    }

    case "timeline":
      return (
        <View
          style={{
            padding: compact ? 10 : 12,
            borderRadius: 10,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          {block.items.map((item, idx) => {
            const color = getToneColor(item.tone, theme);
            const isLast = idx === block.items.length - 1;
            return (
              <View key={`${item.time}-${item.title}-${idx}`} style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ alignItems: "center", width: 16 }}>
                  <View
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 999,
                      backgroundColor: color,
                      marginTop: 4,
                    }}
                  />
                  {!isLast ? (
                    <View
                      style={{
                        width: 2,
                        flex: 1,
                        minHeight: 20,
                        backgroundColor: theme.colors.border,
                        marginVertical: 3,
                      }}
                    />
                  ) : null}
                </View>
                <View style={{ flex: 1, paddingBottom: isLast ? 2 : 12, gap: 3 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <Text style={{ color, fontSize: 11, fontWeight: "700" }}>
                      {interpolateTemplate(item.time, state, computed)}
                    </Text>
                    {item.badge ? (
                      <View
                        style={{
                          paddingHorizontal: 6,
                          paddingVertical: 1,
                          borderRadius: 999,
                          backgroundColor: theme.colors.surface2,
                        }}
                      >
                        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 10, fontWeight: "600" }}>
                          {interpolateTemplate(item.badge, state, computed)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>
                    {interpolateTemplate(item.title, state, computed)}
                  </Text>
                  {item.detail ? (
                    <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 17 }}>
                      {interpolateTemplate(item.detail, state, computed)}
                    </Text>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      );

    case "quadrant": {
      const rows = [
        [block.items[0], block.items[1]],
        [block.items[2], block.items[3]],
      ];
      return (
        <View style={{ gap: 8 }}>
          {block.yAxis ? (
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "600" }}>
              {interpolateTemplate(block.yAxis, state, computed)}
            </Text>
          ) : null}
          <View style={{ gap: 8 }}>
            {rows.map((row, rIdx) => (
              <View key={`qrow-${rIdx}`} style={{ flexDirection: "row", gap: 8 }}>
                {row.map((cell, cIdx) => {
                  const color = getToneColor(cell.tone, theme);
                  return (
                    <View
                      key={`${cell.title}-${rIdx}-${cIdx}`}
                      style={{
                        flex: 1,
                        padding: compact ? 8 : 10,
                        borderRadius: 10,
                        backgroundColor: theme.colors.surface1,
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                        borderTopWidth: 3,
                        borderTopColor: color,
                        gap: 6,
                      }}
                    >
                      <View style={{ gap: 2 }}>
                        <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "700" }}>
                          {interpolateTemplate(cell.title, state, computed)}
                        </Text>
                        {cell.badge ? (
                          <Text style={{ color, fontSize: 10, fontWeight: "600" }}>
                            {interpolateTemplate(cell.badge, state, computed)}
                          </Text>
                        ) : null}
                      </View>
                      <View style={{ gap: 3 }}>
                        {cell.points.map((pt, pIdx) => (
                          <Text
                            key={`${pIdx}-${pt}`}
                            style={{ color: theme.colors.foregroundMuted, fontSize: 11, lineHeight: 16 }}
                          >
                            • {interpolateTemplate(pt, state, computed)}
                          </Text>
                        ))}
                      </View>
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
          {block.xAxis ? (
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "600", textAlign: "right" }}>
              {interpolateTemplate(block.xAxis, state, computed)}
            </Text>
          ) : null}
        </View>
      );
    }

    case "distribution": {
      const SEG_COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#06b6d4", "#f97316", "#64748b"];
      const resolved = block.segments.map((seg, idx) => {
        const val = Math.max(0, resolveNumericValue(seg.value, state, computed));
        const color =
          seg.tone && seg.tone !== "default"
            ? getToneColor(seg.tone, theme)
            : SEG_COLORS[idx % SEG_COLORS.length];
        return { seg, val, color };
      });
      const sum = resolved.reduce((acc, item) => acc + item.val, 0);
      return (
        <View
          style={{
            padding: compact ? 10 : 12,
            borderRadius: 10,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
            gap: 10,
          }}
        >
          {block.title ? (
            <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>
              {interpolateTemplate(block.title, state, computed)}
            </Text>
          ) : null}
          <View
            style={{
              height: 14,
              borderRadius: 999,
              backgroundColor: theme.colors.surface2,
              overflow: "hidden",
              flexDirection: "row",
            }}
          >
            {resolved.map((item, idx) => {
              const pct = sum > 0 ? (item.val / sum) * 100 : 100 / resolved.length;
              if (pct <= 0) return null;
              return (
                <View
                  key={`seg-${idx}`}
                  style={{
                    flex: pct,
                    height: "100%",
                    backgroundColor: item.color,
                    marginRight: idx < resolved.length - 1 ? 1.5 : 0,
                  }}
                />
              );
            })}
          </View>
          <View style={{ gap: 6 }}>
            {resolved.map((item, idx) => {
              const pct = sum > 0 ? (item.val / sum) * 100 : 0;
              return (
                <View
                  key={`leg-${item.seg.label}-${idx}`}
                  style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1 }}>
                    <View style={{ width: 9, height: 9, borderRadius: 999, backgroundColor: item.color }} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "600" }}>
                        {interpolateTemplate(item.seg.label, state, computed)}
                      </Text>
                      {item.seg.note ? (
                        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                          {interpolateTemplate(item.seg.note, state, computed)}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "700" }}>
                    {formatScalar(item.val)}
                    {block.unit ? ` ${block.unit}` : ""} ({Math.round(pct * 10) / 10}%)
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      );
    }
  }
}

function WalkthroughBlockView({
  steps,
  state,
  computed,
  theme,
  compact,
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
  theme: PluginTheme;
  compact: boolean;
}) {
  const [index, setIndex] = useState(0);
  const safeIndex = Math.min(steps.length - 1, Math.max(0, index));
  const current = steps[safeIndex];
  const color = getToneColor(current?.tone, theme);
  const pct = ((safeIndex + 1) / Math.max(1, steps.length)) * 100;

  return (
    <View
      style={{
        borderRadius: 12,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface1,
        overflow: "hidden",
      }}
    >
      <View style={{ height: 4, backgroundColor: theme.colors.surface2 }}>
        <View style={{ height: "100%", width: `${pct}%`, backgroundColor: color }} />
      </View>

      <View style={{ padding: compact ? 10 : 12, gap: 10 }}>
        {/* Step selector pills */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          {steps.map((s, i) => {
            const active = i === safeIndex;
            return (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityLabel={`Step ${i + 1}: ${s.title}`}
                onPress={() => setIndex(i)}
                style={{
                  minWidth: 26,
                  height: 24,
                  paddingHorizontal: 8,
                  borderRadius: 999,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: 1,
                  borderColor: active ? color : theme.colors.border,
                  backgroundColor: active ? color : theme.colors.surface2,
                }}
              >
                <Text
                  style={{
                    color: active ? theme.colors.accentForeground : theme.colors.foregroundMuted,
                    fontSize: 11,
                    fontWeight: "700",
                  }}
                >
                  {i + 1}
                </Text>
              </Pressable>
            );
          })}
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, marginLeft: "auto" }}>
            第 {safeIndex + 1} / {steps.length} 步
          </Text>
        </View>

        {/* Active step content */}
        {current ? (
          <View
            style={{
              padding: compact ? 10 : 12,
              borderRadius: 10,
              backgroundColor: theme.colors.surface0,
              borderWidth: 1,
              borderColor: theme.colors.border,
              gap: 6,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <Text style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "700", flex: 1 }}>
                {interpolateTemplate(current.title, state, computed)}
              </Text>
              {current.badge ? (
                <View
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                    borderRadius: 999,
                    backgroundColor: theme.colors.surface2,
                  }}
                >
                  <Text style={{ color, fontSize: 10, fontWeight: "700" }}>
                    {interpolateTemplate(current.badge, state, computed)}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text selectable style={{ color: theme.colors.foreground, fontSize: 13, lineHeight: 19 }}>
              {interpolateTemplate(current.summary, state, computed)}
            </Text>
            {current.detail ? (
              <Text selectable style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 18 }}>
                {interpolateTemplate(current.detail, state, computed)}
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* Prev / Next controls */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            disabled={safeIndex <= 0}
            onPress={() => setIndex((i) => Math.max(0, i - 1))}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface2,
              opacity: safeIndex <= 0 ? 0.45 : 1,
            }}
          >
            <Icon name="ChevronLeft" size={14} color={theme.colors.foreground} />
            <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "600" }}>上一步</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={safeIndex >= steps.length - 1}
            onPress={() => setIndex((i) => Math.min(steps.length - 1, i + 1))}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: safeIndex >= steps.length - 1 ? theme.colors.border : color,
              backgroundColor: safeIndex >= steps.length - 1 ? theme.colors.surface2 : color,
              opacity: safeIndex >= steps.length - 1 ? 0.45 : 1,
            }}
          >
            <Text
              style={{
                color:
                  safeIndex >= steps.length - 1
                    ? theme.colors.foregroundMuted
                    : theme.colors.accentForeground,
                fontSize: 12,
                fontWeight: "600",
              }}
            >
              下一步
            </Text>
            <Icon
              name="ChevronRight"
              size={14}
              color={
                safeIndex >= steps.length - 1
                  ? theme.colors.foregroundMuted
                  : theme.colors.accentForeground
              }
            />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function ChecklistBlockView({
  title,
  items,
  state,
  computed,
  theme,
  compact,
}: {
  title?: string;
  items: Array<{ id: string; label: string; note?: string; checked?: boolean }>;
  state: StateRecord;
  computed: Record<string, number | string>;
  theme: PluginTheme;
  compact: boolean;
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
    <View
      style={{
        padding: compact ? 10 : 12,
        borderRadius: 10,
        backgroundColor: theme.colors.surface1,
        borderWidth: 1,
        borderColor: theme.colors.border,
        gap: 10,
      }}
    >
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "700", flex: 1 }}>
            {title ? interpolateTemplate(title, state, computed) : "检查清单"}
          </Text>
          <Text style={{ color: theme.colors.statusSuccess, fontSize: 12, fontWeight: "700" }}>
            {doneCount} / {items.length} ({pct}%)
          </Text>
        </View>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.colors.surface2, overflow: "hidden" }}>
          <View
            style={{
              height: "100%",
              width: `${pct}%`,
              borderRadius: 3,
              backgroundColor: theme.colors.statusSuccess,
            }}
          />
        </View>
      </View>

      <View style={{ gap: 6 }}>
        {items.map((item) => {
          const isChecked = checkedMap[item.id] === true;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isChecked }}
              onPress={() =>
                setCheckedMap((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
              }
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                gap: 10,
                padding: 8,
                borderRadius: 8,
                backgroundColor: theme.colors.surface0,
                borderWidth: 1,
                borderColor: isChecked ? theme.colors.statusSuccess : theme.colors.border,
              }}
            >
              <View
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 4,
                  marginTop: 1,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: 1,
                  borderColor: isChecked ? theme.colors.statusSuccess : theme.colors.border,
                  backgroundColor: isChecked ? theme.colors.statusSuccess : theme.colors.surface2,
                }}
              >
                {isChecked ? <Icon name="Check" size={12} color={theme.colors.accentForeground} /> : null}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text
                  style={{
                    color: isChecked ? theme.colors.foregroundMuted : theme.colors.foreground,
                    fontSize: 12,
                    fontWeight: "600",
                    textDecorationLine: isChecked ? "line-through" : "none",
                  }}
                >
                  {interpolateTemplate(item.label, state, computed)}
                </Text>
                {item.note ? (
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                    {interpolateTemplate(item.note, state, computed)}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function TreeBlockView({
  nodes,
  state,
  computed,
  theme,
  compact,
}: {
  nodes: NativeTreeNode[];
  state: StateRecord;
  computed: Record<string, number | string>;
  theme: PluginTheme;
  compact: boolean;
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
        <View key={node.id} style={{ gap: 4 }}>
          <Pressable
            disabled={!hasChildren}
            onPress={() => {
              if (!hasChildren) return;
              setOpenMap((prev) => ({ ...prev, [node.id]: !prev[node.id] }));
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingVertical: 5,
              paddingHorizontal: 8,
              marginLeft: depth * (compact ? 12 : 16),
              borderRadius: 6,
              backgroundColor: depth === 0 ? theme.colors.surface0 : "transparent",
              borderLeftWidth: depth > 0 ? 1 : 0,
              borderLeftColor: theme.colors.border,
            }}
          >
            <Icon
              name={hasChildren ? (isOpen ? "ChevronDown" : "ChevronRight") : "Dot"}
              size={14}
              color={theme.colors.foregroundMuted}
            />
            <View style={{ flex: 1, gap: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <Text
                  selectable
                  style={{
                    color: theme.colors.foreground,
                    fontSize: 12,
                    fontWeight: hasChildren ? "600" : "400",
                  }}
                >
                  {interpolateTemplate(node.label, state, computed)}
                </Text>
                {node.badge ? (
                  <View
                    style={{
                      paddingHorizontal: 6,
                      paddingVertical: 1,
                      borderRadius: 999,
                      backgroundColor: theme.colors.surface2,
                    }}
                  >
                    <Text style={{ color: theme.colors.accent, fontSize: 10, fontWeight: "600" }}>
                      {interpolateTemplate(node.badge, state, computed)}
                    </Text>
                  </View>
                ) : null}
              </View>
              {node.note ? (
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                  {interpolateTemplate(node.note, state, computed)}
                </Text>
              ) : null}
            </View>
          </Pressable>
          {hasChildren && isOpen && node.children ? renderNodes(node.children, depth + 1) : null}
        </View>
      );
    });

  return (
    <View
      style={{
        padding: compact ? 8 : 10,
        borderRadius: 10,
        backgroundColor: theme.colors.surface1,
        borderWidth: 1,
        borderColor: theme.colors.border,
        gap: 4,
      }}
    >
      {renderNodes(nodes, 0)}
    </View>
  );
}

function AccordionBlockView({
  items,
  state,
  computed,
  theme,
  compact,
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
  theme: PluginTheme;
  compact: boolean;
  onChange: (key: string, value: string | number | boolean) => void;
}) {
  const [openIds, setOpenIds] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const item of items) {
      if (item.defaultOpen) init[item.id] = true;
    }
    return init;
  });

  const toggle = (id: string) => {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <View style={{ gap: 8 }}>
      {items.map((item) => {
        const isOpen = openIds[item.id] === true;
        return (
          <View
            key={item.id}
            style={{
              borderRadius: 10,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface1,
              overflow: "hidden",
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              onPress={() => toggle(item.id)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                paddingHorizontal: 12,
                paddingVertical: 10,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                <Icon
                  name={isOpen ? "ChevronDown" : "ChevronRight"}
                  size={15}
                  color={theme.colors.foregroundMuted}
                />
                <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600", flex: 1 }}>
                  {interpolateTemplate(item.title, state, computed)}
                </Text>
              </View>
              {item.badge ? (
                <View
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                    borderRadius: 999,
                    backgroundColor: theme.colors.surface2,
                  }}
                >
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 10, fontWeight: "600" }}>
                    {interpolateTemplate(item.badge, state, computed)}
                  </Text>
                </View>
              ) : null}
            </Pressable>
            {isOpen ? (
              <View
                style={{
                  padding: compact ? 10 : 12,
                  borderTopWidth: 1,
                  borderTopColor: theme.colors.border,
                  backgroundColor: theme.colors.surface0,
                  gap: 8,
                }}
              >
                {item.children.map((child, idx) => (
                  <BlockView
                    key={`${item.id}-${child.type}-${idx}`}
                    block={child}
                    state={state}
                    computed={computed}
                    theme={theme}
                    compact={compact}
                    onChange={onChange}
                  />
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function TabsBlockView({
  items,
  state,
  computed,
  theme,
  compact,
  onChange,
}: {
  items: Array<{ id: string; label: string; children: NativeBlock[] }>;
  state: StateRecord;
  computed: Record<string, number | string>;
  theme: PluginTheme;
  compact: boolean;
  onChange: (key: string, value: string | number | boolean) => void;
}) {
  const [activeId, setActiveId] = useState(items[0]?.id ?? "");
  const activeTab = items.find((t) => t.id === activeId) ?? items[0];

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {items.map((tab) => {
          const isActive = tab.id === activeTab?.id;
          return (
            <Pressable
              key={tab.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              onPress={() => setActiveId(tab.id)}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: isActive ? theme.colors.accent : theme.colors.border,
                backgroundColor: isActive ? theme.colors.accent : theme.colors.surface2,
              }}
            >
              <Text
                style={{
                  color: isActive ? theme.colors.accentForeground : theme.colors.foreground,
                  fontSize: 12,
                  fontWeight: "600",
                }}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {activeTab ? (
        <View style={{ gap: 8 }}>
          {activeTab.children.map((child, idx) => (
            <BlockView
              key={`${activeTab.id}-${child.type}-${idx}`}
              block={child}
              state={state}
              computed={computed}
              theme={theme}
              compact={compact}
              onChange={onChange}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function ControlRow({
  control,
  state,
  theme,
  onChange,
}: {
  control: NativeControl;
  state: StateRecord;
  theme: PluginTheme;
  onChange: (key: string, value: string | number | boolean) => void;
}) {
  switch (control.kind) {
    case "stepper": {
      const current = typeof state[control.bind] === "number" ? (state[control.bind] as number) : control.min;
      const pct = Math.min(100, Math.max(0, ((current - control.min) / (control.max - control.min)) * 100));
      const update = (deltaSteps: number) => {
        const next = computeNextStepperValue(current, deltaSteps, control.min, control.max, control.step);
        onChange(control.bind, next);
      };
      return (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "500" }}>
              {control.label}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Decrease ${control.label}`}
                onPress={() => update(-1)}
                style={({ pressed }) => ({
                  width: 26,
                  height: 26,
                  borderRadius: 6,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: theme.colors.surface2,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <Icon name="Minus" size={13} color={theme.colors.foreground} />
              </Pressable>
              <Text
                style={{
                  color: theme.colors.foreground,
                  fontSize: 12,
                  fontWeight: "600",
                  minWidth: 56,
                  textAlign: "center",
                }}
              >
                {formatScalar(current)}
                {control.unit ? ` ${control.unit}` : ""}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Increase ${control.label}`}
                onPress={() => update(1)}
                style={({ pressed }) => ({
                  width: 26,
                  height: 26,
                  borderRadius: 6,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: theme.colors.surface2,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <Icon name="Plus" size={13} color={theme.colors.foreground} />
              </Pressable>
            </View>
          </View>
          <View
            style={{
              height: 6,
              borderRadius: 3,
              backgroundColor: theme.colors.surface2,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                height: "100%",
                width: `${pct}%`,
                backgroundColor: theme.colors.accent,
                borderRadius: 3,
              }}
            />
          </View>
        </View>
      );
    }

    case "toggle": {
      const value = state[control.bind] === true;
      return (
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "500" }}>
            {control.label}
          </Text>
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: value }}
            onPress={() => onChange(control.bind, !value)}
            style={{
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: value ? theme.colors.accent : theme.colors.border,
              backgroundColor: value ? theme.colors.accent : theme.colors.surface2,
            }}
          >
            <Text
              style={{
                color: value ? theme.colors.accentForeground : theme.colors.foregroundMuted,
                fontSize: 11,
                fontWeight: "600",
              }}
            >
              {value ? "已开启" : "已关闭"}
            </Text>
          </Pressable>
        </View>
      );
    }

    case "select": {
      const current = typeof state[control.bind] === "string" ? (state[control.bind] as string) : "";
      return (
        <View style={{ gap: 6 }}>
          <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "500" }}>
            {control.label}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {control.options.map((opt) => {
              const selected = current === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => onChange(control.bind, opt.value)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: selected ? theme.colors.accent : theme.colors.border,
                    backgroundColor: selected ? theme.colors.accent : theme.colors.surface2,
                  }}
                >
                  <Text
                    style={{
                      color: selected ? theme.colors.accentForeground : theme.colors.foreground,
                      fontSize: 12,
                      fontWeight: selected ? "600" : "400",
                    }}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      );
    }

    case "text_input": {
      const current = typeof state[control.bind] === "string" ? (state[control.bind] as string) : "";
      return (
        <View style={{ gap: 6 }}>
          <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "500" }}>
            {control.label}
          </Text>
          <TextInput
            value={current}
            placeholder={control.placeholder}
            placeholderTextColor={theme.colors.foregroundMuted}
            onChangeText={(text) => onChange(control.bind, text.slice(0, 200))}
            style={{
              color: theme.colors.foreground,
              backgroundColor: theme.colors.surface0,
              borderColor: theme.colors.border,
              borderWidth: 1,
              borderRadius: 6,
              paddingHorizontal: 10,
              paddingVertical: 7,
              fontSize: 12,
            }}
          />
        </View>
      );
    }
  }
}
