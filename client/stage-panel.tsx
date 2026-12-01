import type { PluginAgentPanelProps, PluginClientContext } from "@getpaseo/plugin/client";
import { usePaseo } from "@getpaseo/plugin/client";
import { Icon, Loading, ScrollView } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { PLUGIN_ID, TIMELINE_KIND, TIMELINE_VERSION } from "../shared/constants";
import { type IntelligentUiPayload, intelligentUiDataSchema } from "../shared/schema";
import {
  clearSelectedStageWidget,
  makeAgentScopeKey,
  setSelectedStageWidget,
  useSelectedStageWidget,
} from "./store";
import { IntelligentUiView } from "./ui-card";

interface StageWidgetRecord {
  widgetId: string;
  payload: IntelligentUiPayload;
  seqEnd: number;
}

type TimelinePage = Awaited<
  ReturnType<ReturnType<ReturnType<typeof usePaseo>["agents"]["ref"]>["timeline"]["refetch"]>
>;

function extractWidgetsFromPage(page: TimelinePage): StageWidgetRecord[] {
  const result: StageWidgetRecord[] = [];
  for (const entry of page.entries) {
    const rawItem = entry.item;
    if (
      rawItem.type !== "plugin" ||
      rawItem.pluginId !== PLUGIN_ID ||
      rawItem.kind !== TIMELINE_KIND ||
      rawItem.version !== TIMELINE_VERSION
    ) {
      continue;
    }
    const parsed = intelligentUiDataSchema.safeParse(rawItem.data);
    if (!parsed.success) continue;
    result.push({
      widgetId: parsed.data.widgetId,
      payload: parsed.data,
      seqEnd: entry.seqEnd,
    });
  }
  return result;
}

function mergeWidgets(
  existing: StageWidgetRecord[],
  incoming: StageWidgetRecord[],
): StageWidgetRecord[] {
  const byId = new Map<string, StageWidgetRecord>();
  for (const item of existing) {
    byId.set(item.widgetId, item);
  }
  for (const item of incoming) {
    byId.set(item.widgetId, item);
  }
  return Array.from(byId.values()).sort((a, b) => b.seqEnd - a.seqEnd);
}

export function createStagePanelComponent(client: PluginClientContext) {
  function StagePanelInner({ params, host, theme, layout }: PluginAgentPanelProps) {
    const agentId = params.agentId;
    const scopeKey = makeAgentScopeKey(host.id, agentId);
    const paseo = usePaseo();
    const selectedFromStore = useSelectedStageWidget(host.id, agentId);

    const [items, setItems] = useState<StageWidgetRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadingOlder, setLoadingOlder] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [hasOlder, setHasOlder] = useState(false);
    const [startCursor, setStartCursor] = useState<TimelinePage["startCursor"]>(null);

    const epochRef = useRef<string | null>(null);
    const requestGenRef = useRef(0);
    const activeScopeRef = useRef(scopeKey);
    const inFlightRef = useRef<"tail" | "before" | null>(null);

    activeScopeRef.current = scopeKey;

    const fetchPage = useCallback(
      async (mode: "tail" | "before", cursorOverride?: TimelinePage["startCursor"]) => {
        if (mode === "before" && inFlightRef.current !== null) {
          return;
        }
        const gen = ++requestGenRef.current;
        const reqScope = scopeKey;
        inFlightRef.current = mode;

        if (mode === "tail") {
          setLoading(true);
        } else {
          setLoadingOlder(true);
        }
        setError(null);

        try {
          const cursorToUse = cursorOverride ?? startCursor;
          const page = await paseo.agents.ref(agentId).timeline.refetch(
            mode === "tail"
              ? { projection: "canonical", direction: "tail", limit: 50 }
              : {
                  projection: "canonical",
                  direction: "before",
                  cursor: cursorToUse ?? undefined,
                  limit: 50,
                },
          );

          // Discard stale responses from superseded requests or previous host/agent.
          if (gen !== requestGenRef.current || activeScopeRef.current !== reqScope) {
            return;
          }

          if (page.error) {
            setError(page.error);
            return;
          }

          const epochChanged =
            epochRef.current !== null && page.epoch !== epochRef.current;
          const needsReset = Boolean(page.reset || page.staleCursor || page.gap || epochChanged);
          epochRef.current = page.epoch;

          if (needsReset) {
            clearSelectedStageWidget(host.id, agentId);
            setItems([]);
            setHasOlder(false);
            setStartCursor(null);
            if (mode === "before") {
              inFlightRef.current = null;
              await fetchPage("tail", null);
              return;
            }
          }

          const extracted = extractWidgetsFromPage(page);
          setItems((prev) =>
            mode === "tail" || needsReset
              ? mergeWidgets([], extracted)
              : mergeWidgets(prev, extracted),
          );
          setHasOlder(Boolean(page.hasOlder));
          setStartCursor(page.startCursor);
        } catch (err) {
          if (gen !== requestGenRef.current || activeScopeRef.current !== reqScope) {
            return;
          }
          setError(err instanceof Error ? err.message : "加载历史 UI 组件失败。");
        } finally {
          if (gen === requestGenRef.current && activeScopeRef.current === reqScope) {
            inFlightRef.current = null;
            setLoading(false);
            setLoadingOlder(false);
          }
        }
      },
      [paseo, host.id, agentId, scopeKey, startCursor],
    );

    useEffect(() => {
      requestGenRef.current += 1;
      inFlightRef.current = null;
      epochRef.current = null;
      setItems([]);
      setHasOlder(false);
      setStartCursor(null);
      setError(null);
      void fetchPage("tail", null);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [scopeKey]);

    const mergedItems = useMemo(() => {
      if (!selectedFromStore) return items;
      if (items.some((item) => item.widgetId === selectedFromStore.widgetId)) {
        return items;
      }
      return [
        {
          widgetId: selectedFromStore.widgetId,
          payload: selectedFromStore.payload,
          seqEnd: Number.MAX_SAFE_INTEGER,
        },
        ...items,
      ];
    }, [items, selectedFromStore]);

    const activeWidget = useMemo(() => {
      if (selectedFromStore) {
        const match = mergedItems.find((i) => i.widgetId === selectedFromStore.widgetId);
        if (match) return match;
      }
      return mergedItems[0] ?? null;
    }, [mergedItems, selectedFromStore]);

    const selectWidget = (record: StageWidgetRecord) => {
      setSelectedStageWidget(host.id, agentId, {
        widgetId: record.widgetId,
        payload: record.payload,
      });
    };

    if (loading && mergedItems.length === 0) {
      return <Loading />;
    }

    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
        {/* Top toolbar */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 14,
            paddingVertical: 10,
            backgroundColor: theme.colors.surface1,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon name="LayoutGrid" size={16} color={theme.colors.accent} />
            <Text style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "600" }}>
              Intelligent UI 舞台 ({mergedItems.length})
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {hasOlder ? (
              <Pressable
                accessibilityRole="button"
                disabled={loadingOlder || loading}
                onPress={() => void fetchPage("before")}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface2,
                  opacity: loadingOlder || loading ? 0.6 : 1,
                }}
              >
                <Text style={{ color: theme.colors.foreground, fontSize: 12 }}>
                  {loadingOlder ? "加载中..." : "加载更早"}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              disabled={loading}
              onPress={() => void fetchPage("tail", null)}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface2,
              }}
            >
              <Text style={{ color: theme.colors.foreground, fontSize: 12 }}>刷新</Text>
            </Pressable>
          </View>
        </View>

        {error ? (
          <View
            style={{
              margin: 12,
              padding: 10,
              borderRadius: 8,
              backgroundColor: theme.colors.surface1,
              borderWidth: 1,
              borderColor: theme.colors.statusDanger,
            }}
          >
            <Text style={{ color: theme.colors.statusDanger, fontSize: 12 }}>{error}</Text>
          </View>
        ) : null}

        {mergedItems.length === 0 ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 8 }}>
            <Icon name="Sparkles" size={24} color={theme.colors.foregroundMuted} />
            <Text style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "600" }}>
              暂无 Intelligent UI 组件
            </Text>
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, textAlign: "center" }}>
              可在对话中输入 /ui-demo 生成演示卡片，或让 Agent 调用 render_intelligent_ui 工具。
            </Text>
          </View>
        ) : (
          <View style={{ flex: 1, flexDirection: layout.compact ? "column" : "row" }}>
            {/* Widget selector */}
            <View
              style={
                layout.compact
                  ? {
                      borderBottomWidth: 1,
                      borderBottomColor: theme.colors.border,
                      backgroundColor: theme.colors.surface1,
                      padding: 8,
                    }
                  : {
                      width: 240,
                      borderRightWidth: 1,
                      borderRightColor: theme.colors.border,
                      backgroundColor: theme.colors.surface1,
                      padding: 10,
                    }
              }
            >
              <ScrollView horizontal={layout.compact}>
                <View
                  style={{
                    flexDirection: layout.compact ? "row" : "column",
                    gap: 6,
                  }}
                >
                  {mergedItems.map((record) => {
                    const isSelected = activeWidget?.widgetId === record.widgetId;
                    return (
                      <Pressable
                        key={record.widgetId}
                        accessibilityRole="button"
                        onPress={() => selectWidget(record)}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: isSelected ? theme.colors.accent : theme.colors.border,
                          backgroundColor: isSelected
                            ? theme.colors.surface2
                            : theme.colors.surface0,
                          maxWidth: layout.compact ? 200 : undefined,
                        }}
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            color: theme.colors.foreground,
                            fontSize: 12,
                            fontWeight: isSelected ? "600" : "400",
                          }}
                        >
                          {record.payload.title}
                        </Text>
                        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 10 }}>
                          {record.payload.mode === "native" ? "Native" : "Static HTML"}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
            </View>

            {/* Active stage */}
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: layout.compact ? 12 : 16 }}>
              {activeWidget ? (
                <IntelligentUiView
                  client={client}
                  agentId={agentId}
                  hostId={host.id}
                  payload={activeWidget.payload}
                  theme={theme}
                  layout={layout}
                  inStage
                />
              ) : null}
            </ScrollView>
          </View>
        )}
      </View>
    );
  }

  return function IntelligentUiStagePanel(props: PluginAgentPanelProps) {
    const scopeKey = makeAgentScopeKey(props.host.id, props.params.agentId);
    return <StagePanelInner key={scopeKey} {...props} />;
  };
}
