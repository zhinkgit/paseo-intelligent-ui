import type {
  PluginClientContext,
  PluginTimelineItemProps,
} from "@getpaseo/plugin/client";
import { useAgent, useComposers, useSettings } from "@getpaseo/plugin/client";
import { Icon, Modal, ScrollView, copyText, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { LIMITS, STAGE_PANEL_ID } from "../shared/constants";
import { validateStaticHtmlSnippet } from "../shared/html-sandbox";
import type { IntelligentUiPayload, NativeAction } from "../shared/schema";
import { intelligentUiSettings } from "../shared/settings";
import { type FrozenDraftProposal, buildFixedDraftProposal } from "./draft-format";
import { NativeRenderer } from "./native-renderer";
import { makeWidgetScopeKey, resetWidgetState, setSelectedStageWidget } from "./store";
import { StaticHtmlFrame } from "./web";

export interface IntelligentUiViewProps {
  client: PluginClientContext;
  agentId: string;
  hostId: string;
  payload: IntelligentUiPayload;
  theme: PluginTimelineItemProps["theme"];
  layout: PluginTimelineItemProps["layout"];
  inStage?: boolean;
}

export function IntelligentUiView({
  client,
  agentId,
  hostId,
  payload,
  theme,
  layout,
  inStage = false,
}: IntelligentUiViewProps) {
  const toast = useToast();
  const settings = useSettings(intelligentUiSettings);
  const workspaceId = useAgent(agentId, (agent) => agent.workspaceId);
  const agentTitle = useAgent(agentId, (agent) => agent.title);
  const targetComposers = useComposers({ agentId });

  const [showSource, setShowSource] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [pendingProposal, setPendingProposal] = useState<FrozenDraftProposal | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const pendingProposalRef = useRef<FrozenDraftProposal | null>(null);
  const confirmLockRef = useRef(false);

  const scopeKey = makeWidgetScopeKey(hostId, agentId, payload.widgetId);

  const setPendingBoth = (next: FrozenDraftProposal | null) => {
    pendingProposalRef.current = next;
    setPendingProposal(next);
  };

  // Clear any pending draft confirmation when target identity changes or unmounts.
  useEffect(() => {
    confirmLockRef.current = false;
    setPendingBoth(null);
    return () => {
      confirmLockRef.current = false;
      pendingProposalRef.current = null;
    };
  }, [hostId, agentId, payload.widgetId]);

  const maxInlineHeight =
    settings.status === "ready" ? Number(settings.values.maxInlineHeight) : 480;

  const htmlValidation = useMemo(() => {
    if (payload.mode !== "html" || !payload.html) return null;
    return validateStaticHtmlSnippet(payload.html.code);
  }, [payload]);

  const getSourceText = () => {
    if (payload.mode === "html" && payload.html) {
      return payload.html.code;
    }
    return JSON.stringify(payload.native ?? {}, null, 2);
  };

  const handleActionPress = ({
    action,
    state,
    computed,
  }: {
    action: NativeAction;
    state: Record<string, string | number | boolean>;
    computed: Record<string, number | string>;
  }) => {
    if (pendingProposalRef.current) {
      toast.show("请先确认或取消当前待插入草稿。", { variant: "info" });
      return;
    }
    const proposal = buildFixedDraftProposal({
      hostId,
      agentId,
      widgetId: payload.widgetId,
      title: payload.title,
      actionId: action.id,
      actionLabel: action.label,
      state,
      computed,
    });
    setPendingBoth(proposal);
  };

  const handleConfirmInsert = async () => {
    const snapshot = pendingProposalRef.current;
    if (!snapshot || confirmLockRef.current) return;
    if (
      snapshot.hostId !== hostId ||
      snapshot.agentId !== agentId ||
      snapshot.widgetId !== payload.widgetId
    ) {
      setPendingBoth(null);
      return;
    }

    confirmLockRef.current = true;
    setSubmitting(true);
    let inserted = false;
    let targetComposer: ReturnType<PluginClientContext["composers"]>[number] | undefined;

    try {
      const resolved = client.composers({ agentId: snapshot.agentId });
      targetComposer = resolved[0];
      if (!targetComposer) {
        toast.error("当前会话无可用输入框，无法插入草稿。");
        return;
      }
      targetComposer.insertText(snapshot.draftText);
      inserted = true;
      // Consume ref synchronously before React re-renders so stale callbacks cannot re-insert.
      setPendingBoth(null);
      toast.show("已插入草稿，请在输入框确认后发送。", { variant: "success" });
    } catch (err) {
      if (!inserted) {
        toast.error(err instanceof Error ? err.message : "插入草稿失败。");
      }
    } finally {
      confirmLockRef.current = false;
      setSubmitting(false);
    }

    if (inserted && targetComposer) {
      try {
        await targetComposer.focus();
      } catch {
        // Focusing is best-effort after the draft is already inserted.
      }
    }
  };

  const handleCopySource = async () => {
    try {
      await copyText(getSourceText());
      toast.show("源码已复制。", { variant: "success" });
    } catch {
      toast.error("复制失败，当前环境不支持剪贴板访问。");
    }
  };

  const handleOpenStage = () => {
    setSelectedStageWidget(hostId, agentId, {
      widgetId: payload.widgetId,
      payload,
    });
    if (workspaceId) {
      client.openPanel(STAGE_PANEL_ID, { workspaceId, agentId });
    } else {
      setModalOpen(true);
    }
  };

  const htmlHeight = Math.min(
    inStage ? LIMITS.maxHtmlHeight : maxInlineHeight,
    Math.max(LIMITS.minHtmlHeight, payload.height ?? LIMITS.defaultHtmlHeight),
  );

  const targetHasComposer = targetComposers.length > 0;

  const renderDraftConfirmation = () => {
    if (!pendingProposal) return null;
    return (
      <View
        style={{
          padding: 10,
          borderRadius: 8,
          backgroundColor: theme.colors.surface1,
          borderWidth: 1,
          borderColor: theme.colors.accent,
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "600", flex: 1 }}>
            确认插入草稿到：{agentTitle ?? agentId}
          </Text>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
            仅插入草稿，不自动发送
          </Text>
        </View>
        <View
          style={{
            padding: 8,
            borderRadius: 6,
            backgroundColor: theme.colors.surface0,
            borderWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          <Text
            selectable
            style={{
              color: theme.colors.foreground,
              fontSize: 11,
              fontFamily: "monospace",
            }}
          >
            {pendingProposal.draftText.trim()}
          </Text>
        </View>
        {!targetHasComposer ? (
          <Text style={{ color: theme.colors.statusDanger, fontSize: 11 }}>
            当前目标会话无可用输入框（可能已关闭或归档）。
          </Text>
        ) : null}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            disabled={!targetHasComposer || submitting}
            onPress={() => void handleConfirmInsert()}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 6,
              backgroundColor:
                !targetHasComposer || submitting
                  ? theme.colors.surface2
                  : theme.colors.accent,
              opacity: !targetHasComposer || submitting ? 0.5 : 1,
            }}
          >
            <Text
              style={{
                color:
                  !targetHasComposer || submitting
                    ? theme.colors.foregroundMuted
                    : theme.colors.accentForeground,
                fontSize: 12,
                fontWeight: "600",
              }}
            >
              {submitting ? "插入中..." : "确认插入草稿"}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setPendingBoth(null)}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface2,
            }}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: 12 }}>取消</Text>
          </Pressable>
        </View>
      </View>
    );
  };

  const renderContent = (forModal = false) => {
    if (payload.mode === "native" && payload.native) {
      return (
        <NativeRenderer
          scopeKey={scopeKey}
          doc={payload.native}
          theme={theme}
          compact={layout.compact}
          onActionPress={handleActionPress}
        />
      );
    }

    if (payload.mode === "html" && payload.html) {
      if (layout.platform === "web" && htmlValidation?.ok) {
        return (
          <StaticHtmlFrame
            sanitizedHtml={htmlValidation.sanitizedHtml}
            title={payload.title}
            height={forModal ? Math.min(680, Math.max(420, htmlHeight)) : htmlHeight}
            colors={theme.colors}
          />
        );
      }

      const fallbackMessage =
        layout.platform !== "web"
          ? "移动端暂不渲染 HTML/SVG 视图，可在桌面端或浏览器查看完整图形。"
          : htmlValidation && !htmlValidation.ok
            ? `受限静态预览校验未通过：${htmlValidation.reason}`
            : "HTML 视图不可用。";

      return (
        <View
          style={{
            padding: 12,
            borderRadius: 8,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
            gap: 8,
          }}
        >
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
            {fallbackMessage}
          </Text>
          {payload.html.fallbackSummary ? (
            <Text selectable style={{ color: theme.colors.foreground, fontSize: 13 }}>
              {payload.html.fallbackSummary}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => void handleCopySource()}
            style={{
              alignSelf: "flex-start",
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 6,
              backgroundColor: theme.colors.surface2,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "600" }}>
              复制 HTML 源码
            </Text>
          </Pressable>
        </View>
      );
    }

    return (
      <Text style={{ color: theme.colors.statusDanger, fontSize: 12 }}>
        无效的 Intelligent UI 载荷。
      </Text>
    );
  };

  return (
    <View
      style={{
        borderRadius: 12,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface0,
        overflow: "hidden",
      }}
    >
      {/* Card header */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          paddingHorizontal: 12,
          paddingVertical: 10,
          backgroundColor: theme.colors.surface1,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
        }}
      >
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View
            style={{
              paddingHorizontal: 6,
              paddingVertical: 2,
              borderRadius: 4,
              backgroundColor: theme.colors.surface2,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Text
              style={{
                color: payload.mode === "native" ? theme.colors.statusSuccess : theme.colors.accent,
                fontSize: 10,
                fontWeight: "700",
              }}
            >
              {payload.mode === "native" ? "NATIVE" : "STATIC HTML"}
            </Text>
          </View>
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              color: theme.colors.foreground,
              fontSize: 13,
              fontWeight: "600",
            }}
          >
            {payload.title}
          </Text>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {payload.mode === "native" && payload.native?.state ? (
            <HeaderActionButton
              icon="RotateCcw"
              label="重置参数"
              theme={theme}
              onPress={() => {
                resetWidgetState(scopeKey, payload.native?.state);
                setPendingBoth(null);
              }}
            />
          ) : null}
          <HeaderActionButton
            icon="Code"
            label={showSource ? "隐藏源码" : "查看源码"}
            theme={theme}
            onPress={() => setShowSource((v) => !v)}
          />
          {!inStage ? (
            <HeaderActionButton
              icon="PanelRightOpen"
              label="在舞台打开"
              theme={theme}
              onPress={handleOpenStage}
            />
          ) : null}
          <HeaderActionButton
            icon="Maximize2"
            label="弹窗放大"
            theme={theme}
            onPress={() => setModalOpen(true)}
          />
        </View>
      </View>

      {/* Body */}
      <View style={{ padding: layout.compact ? 10 : 12, gap: 10 }}>
        {payload.summary ? (
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
            {payload.summary}
          </Text>
        ) : null}

        {renderContent(false)}

        {!modalOpen ? renderDraftConfirmation() : null}

        {/* Source viewer */}
        {showSource ? (
          <View
            style={{
              padding: 10,
              borderRadius: 8,
              backgroundColor: theme.colors.surface1,
              borderWidth: 1,
              borderColor: theme.colors.border,
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "600" }}>
                原始载荷（{payload.mode === "html" ? "HTML/SVG" : "Native JSON"}）
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleCopySource()}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 5,
                  backgroundColor: theme.colors.surface2,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                }}
              >
                <Text style={{ color: theme.colors.foreground, fontSize: 11 }}>复制</Text>
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 220 }}>
              <Text
                selectable
                style={{
                  color: theme.colors.foregroundMuted,
                  fontSize: 11,
                  fontFamily: "monospace",
                }}
              >
                {getSourceText()}
              </Text>
            </ScrollView>
          </View>
        ) : null}
      </View>

      {/* Enlarged modal */}
      <Modal title={payload.title} open={modalOpen} onOpenChange={setModalOpen}>
        <Modal.Content>
          <View style={{ gap: 12 }}>
            {payload.summary ? (
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
                {payload.summary}
              </Text>
            ) : null}
            {renderContent(true)}
            {modalOpen ? renderDraftConfirmation() : null}
          </View>
        </Modal.Content>
      </Modal>
    </View>
  );
}

function HeaderActionButton({
  icon,
  label,
  theme,
  onPress,
}: {
  icon: string;
  label: string;
  theme: PluginTimelineItemProps["theme"];
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        padding: 5,
        borderRadius: 6,
        backgroundColor: pressed ? theme.colors.surface2 : "transparent",
      })}
    >
      <Icon name={icon} size={14} color={theme.colors.foregroundMuted} />
    </Pressable>
  );
}

export function createIntelligentUiTimelineComponent(client: PluginClientContext) {
  return function IntelligentUiTimelineCard({
    agentId,
    host,
    item,
    theme,
    layout,
  }: PluginTimelineItemProps<IntelligentUiPayload>) {
    return (
      <IntelligentUiView
        client={client}
        agentId={agentId}
        hostId={host.id}
        payload={item.data}
        theme={theme}
        layout={layout}
      />
    );
  };
}
