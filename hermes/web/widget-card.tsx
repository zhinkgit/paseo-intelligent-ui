import {
  type ReadonlyAtom,
  type ToolMediaRendererProps,
  host,
  useValue,
} from "@hermes/plugin-sdk";
import { useEffect, useMemo, useRef, useState } from "react";
import { LIMITS } from "../../shared/constants";
import { formatIntelligentUiDraft } from "../../shared/draft-format";
import { type ScalarValue, type StateRecord, createSafeDict, isForbiddenKey } from "../../shared/expr";
import {
  type ThemePalette,
  buildStaticHtmlSrcDoc,
  validateStaticHtmlSnippet,
} from "../../shared/html-sandbox";
import type { IntelligentUiPayload, NativeAction } from "../../shared/schema";
import { parseHermesEnvelope, parseVirtualAnchor } from "../envelope";
import { NativeDomRenderer } from "./native-dom-renderer";

interface HermesFrozenDraft {
  readonly sourceKey: string;
  readonly sessionId: string;
  readonly widgetId: string;
  readonly actionId: string;
  readonly draftText: string;
}

function readHostThemePalette(): ThemePalette {
  const defaults: ThemePalette = {
    surface0: "#141417",
    surface1: "#1c1c22",
    surface2: "#26262f",
    border: "#383844",
    foreground: "#ececf1",
    foregroundMuted: "#9a9aa6",
    accent: "#3b82f6",
    accentForeground: "#ffffff",
    statusSuccess: "#22c55e",
    statusWarning: "#f59e0b",
    statusDanger: "#ef4444",
  };

  if (typeof document === "undefined" || typeof getComputedStyle === "undefined") {
    return defaults;
  }
  const style = getComputedStyle(document.documentElement);
  const pick = (vars: string[], fallback: string) => {
    for (const v of vars) {
      const val = style.getPropertyValue(v).trim();
      if (val) return val;
    }
    return fallback;
  };
  return {
    surface0: pick(["--ui-bg-primary", "--background"], defaults.surface0),
    surface1: pick(["--ui-bg-secondary", "--card"], defaults.surface1),
    surface2: pick(["--ui-bg-tertiary", "--muted"], defaults.surface2),
    border: pick(["--ui-border-primary", "--border"], defaults.border),
    foreground: pick(["--ui-text-primary", "--foreground"], defaults.foreground),
    foregroundMuted: pick(["--ui-text-secondary", "--muted-foreground"], defaults.foregroundMuted),
    accent: pick(["--ui-accent-primary", "--primary"], defaults.accent),
    accentForeground: pick(["--ui-accent-foreground"], defaults.accentForeground),
    statusSuccess: pick(["--ui-status-success"], defaults.statusSuccess),
    statusWarning: pick(["--ui-status-warning"], defaults.statusWarning),
    statusDanger: pick(["--ui-status-danger"], defaults.statusDanger),
  };
}

export function HermesIntelligentUiSlot({
  file,
  result,
  sessionId,
  fallback,
  prefs,
}: ToolMediaRendererProps & { prefs: ReadonlyAtom<{ maxInlineHeight: string }> }) {
  const currentPrefs = useValue(prefs);
  const maxInlineHeight = Number(currentPrefs.maxInlineHeight) || 480;
  const isVirtualAnchor = parseVirtualAnchor(file.path) !== null;
  const parsed = useMemo(
    () => (isVirtualAnchor ? parseHermesEnvelope(result, file.path) : null),
    [isVirtualAnchor, result, file.path],
  );

  // Only claim paths inside our virtual namespace.
  if (!isVirtualAnchor || !parsed) {
    return <>{fallback}</>;
  }

  if (!parsed.ok) {
    return (
      <div
        style={{
          margin: "8px 0",
          padding: 12,
          borderRadius: 10,
          border: "1px solid var(--ui-border-primary, rgba(128,128,140,0.3))",
          background: "var(--ui-bg-secondary, #1c1c22)",
          color: "var(--ui-text-secondary, #9a9aa6)",
          fontSize: 12,
        }}
      >
        <div style={{ fontWeight: 600, color: "var(--ui-text-primary, #ececf1)", marginBottom: 4 }}>
          Intelligent UI 卡片不可用
        </div>
        <div>{parsed.reason}</div>
      </div>
    );
  }

  const trimmedSessionId = typeof sessionId === "string" ? sessionId.trim() : "";
  const cardKey = `${trimmedSessionId}::${parsed.envelope.payload.widgetId}`;

  return (
    <HermesWidgetCard
      key={cardKey}
      payload={parsed.envelope.payload}
      sessionId={sessionId}
      maxInlineHeight={maxInlineHeight}
    />
  );
}

function HermesWidgetCard({
  payload,
  sessionId,
  maxInlineHeight,
}: {
  payload: IntelligentUiPayload;
  sessionId: null | string;
  maxInlineHeight: number;
}) {
  const trimmedSessionId = typeof sessionId === "string" ? sessionId.trim() : "";
  const validSessionId =
    trimmedSessionId && trimmedSessionId !== "new" ? trimmedSessionId : null;
  const sourceIdentity = `${validSessionId ?? ""}::${payload.widgetId}`;

  // Component-local state scoped strictly to this card instance (immune to focus changes across panes).
  const [state, setState] = useState<StateRecord>(() => createSafeDict(payload.native?.state));
  const [showSource, setShowSource] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [pendingDraft, setPendingDraft] = useState<HermesFrozenDraft | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ kind: "ok" | "err" | "info"; text: string } | null>(null);

  const pendingRef = useRef<HermesFrozenDraft | null>(null);
  const opGenRef = useRef(0);
  const inFlightGenRef = useRef<number | null>(null);
  const sourceIdentityRef = useRef(sourceIdentity);
  sourceIdentityRef.current = sourceIdentity;

  const setPendingBoth = (next: HermesFrozenDraft | null) => {
    pendingRef.current = next;
    setPendingDraft(next);
  };

  useEffect(() => {
    opGenRef.current += 1;
    inFlightGenRef.current = null;
    setSubmitting(false);
    setPendingBoth(null);
    setStatusMessage(null);
    return () => {
      opGenRef.current += 1;
      inFlightGenRef.current = null;
      pendingRef.current = null;
    };
  }, [sourceIdentity]);

  const setKey = (key: string, value: ScalarValue) => {
    if (isForbiddenKey(key)) return;
    setState((prev) => {
      const next = createSafeDict(prev);
      next[key] = value;
      return next;
    });
  };

  const reset = () => {
    setState(createSafeDict(payload.native?.state));
  };

  const htmlValidation = useMemo(() => {
    if (payload.mode !== "html" || !payload.html) return null;
    return validateStaticHtmlSnippet(payload.html.code);
  }, [payload]);

  const htmlSrcDoc = useMemo(() => {
    if (!htmlValidation?.ok) return null;
    return buildStaticHtmlSrcDoc(htmlValidation.sanitizedHtml, readHostThemePalette());
  }, [htmlValidation]);

  const getSourceText = () => {
    if (payload.mode === "html" && payload.html) return payload.html.code;
    return JSON.stringify(payload.native ?? {}, null, 2);
  };

  const handleCopySource = async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(getSourceText());
        setStatusMessage({ kind: "ok", text: "源码已复制到剪贴板。" });
      } else {
        setStatusMessage({ kind: "err", text: "当前浏览器不支持剪贴板写入。" });
      }
    } catch {
      setStatusMessage({ kind: "err", text: "复制源码失败。" });
    }
  };

  const handleActionPress = ({
    action,
    state: currentState,
    computed,
  }: {
    action: NativeAction;
    state: Record<string, string | number | boolean>;
    computed: Record<string, number | string>;
  }) => {
    if (pendingRef.current) {
      setStatusMessage({ kind: "info", text: "请先确认或取消当前待插入草稿。" });
      return;
    }
    if (!validSessionId) {
      setStatusMessage({ kind: "err", text: "当前卡片缺少有效目标会话，无法插入草稿。" });
      return;
    }
    const draftText = formatIntelligentUiDraft({
      title: payload.title,
      actionId: action.id,
      actionLabel: action.label,
      state: currentState,
      computed,
    });
    setStatusMessage(null);
    setPendingBoth(
      Object.freeze({
        sourceKey: sourceIdentity,
        sessionId: validSessionId,
        widgetId: payload.widgetId,
        actionId: action.id,
        draftText,
      }),
    );
  };

  const handleConfirmInsert = async () => {
    const snapshot = pendingRef.current;
    if (!snapshot || inFlightGenRef.current !== null) return;
    if (snapshot.sourceKey !== sourceIdentityRef.current) {
      setPendingBoth(null);
      return;
    }

    const myGen = ++opGenRef.current;
    inFlightGenRef.current = myGen;
    setSubmitting(true);
    setStatusMessage(null);

    try {
      const ok = await host.composer.insertText(snapshot.sessionId, snapshot.draftText, {
        mode: "block",
      });
      if (opGenRef.current !== myGen || sourceIdentityRef.current !== snapshot.sourceKey) {
        return;
      }
      if (ok) {
        setPendingBoth(null);
        setStatusMessage({ kind: "ok", text: "已插入草稿，请在输入框确认后发送。" });
      } else {
        setStatusMessage({
          kind: "err",
          text: "目标会话输入框当前不可用，草稿未插入，请稍后重试。",
        });
      }
    } catch (err) {
      if (opGenRef.current !== myGen || sourceIdentityRef.current !== snapshot.sourceKey) {
        return;
      }
      setStatusMessage({
        kind: "err",
        text: err instanceof Error ? err.message : "插入草稿失败。",
      });
    } finally {
      if (inFlightGenRef.current === myGen) {
        inFlightGenRef.current = null;
      }
      if (opGenRef.current === myGen && sourceIdentityRef.current === snapshot.sourceKey) {
        setSubmitting(false);
      }
    }
  };

  const htmlHeight = Math.min(
    expanded ? LIMITS.maxHtmlHeight : maxInlineHeight,
    Math.max(LIMITS.minHtmlHeight, payload.height ?? LIMITS.defaultHtmlHeight),
  );

  return (
    <div
      style={{
        margin: "8px 0",
        borderRadius: 12,
        border: "1px solid var(--ui-border-primary, rgba(128,128,140,0.3))",
        background: "var(--ui-bg-primary, #141417)",
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          padding: "10px 12px",
          background: "var(--ui-bg-secondary, #1c1c22)",
          borderBottom: "1px solid var(--ui-border-primary, rgba(128,128,140,0.3))",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
          <span
            style={{
              padding: "2px 6px",
              borderRadius: 4,
              background: "var(--ui-bg-tertiary, #26262f)",
              border: "1px solid var(--ui-border-primary, rgba(128,128,140,0.3))",
              color:
                payload.mode === "native"
                  ? "var(--ui-status-success, #22c55e)"
                  : "var(--ui-accent-primary, #3b82f6)",
              fontSize: 10,
              fontWeight: 700,
              flexShrink: 0,
            }}
          >
            {payload.mode === "native" ? "NATIVE" : "STATIC HTML"}
          </span>
          <span
            style={{
              color: "var(--ui-text-primary, #ececf1)",
              fontSize: 13,
              fontWeight: 600,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {payload.title}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
          {payload.mode === "native" && payload.native?.state ? (
            <HeaderBtn
              label="重置"
              onClick={() => {
                reset();
                setPendingBoth(null);
                setStatusMessage(null);
              }}
            />
          ) : null}
          <HeaderBtn label={showSource ? "隐藏源码" : "源码"} onClick={() => setShowSource((v) => !v)} />
          {payload.mode === "html" ? (
            <HeaderBtn label={expanded ? "收起" : "放大"} onClick={() => setExpanded((v) => !v)} />
          ) : null}
        </div>
      </div>

      {/* Body */}
      <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
        {payload.summary ? (
          <div style={{ color: "var(--ui-text-secondary, #9a9aa6)", fontSize: 12 }}>
            {payload.summary}
          </div>
        ) : null}

        {payload.mode === "native" && payload.native ? (
          <NativeDomRenderer
            doc={payload.native}
            state={state}
            onChange={setKey}
            onActionPress={handleActionPress}
          />
        ) : payload.mode === "html" && payload.html ? (
          htmlValidation?.ok && htmlSrcDoc ? (
            <iframe
              title={payload.title}
              sandbox=""
              srcDoc={htmlSrcDoc}
              referrerPolicy="no-referrer"
              style={{
                width: "100%",
                height: htmlHeight,
                border: "none",
                borderRadius: 8,
                display: "block",
                background: "var(--ui-bg-primary, #141417)",
              }}
            />
          ) : (
            <div
              style={{
                padding: 12,
                borderRadius: 8,
                background: "var(--ui-bg-secondary, #1c1c22)",
                border: "1px solid var(--ui-border-primary, rgba(128,128,140,0.3))",
                display: "flex",
                flexDirection: "column",
                gap: 8,
                fontSize: 12,
              }}
            >
              <div style={{ color: "var(--ui-text-secondary, #9a9aa6)" }}>
                受限静态预览校验未通过：{htmlValidation && !htmlValidation.ok ? htmlValidation.reason : "HTML 视图不可用"}
              </div>
              {payload.html.fallbackSummary ? (
                <div style={{ color: "var(--ui-text-primary, #ececf1)" }}>
                  {payload.html.fallbackSummary}
                </div>
              ) : null}
              <HeaderBtn label="复制 HTML 源码" onClick={() => void handleCopySource()} />
            </div>
          )
        ) : null}

        {/* Frozen draft preview confirmation bar */}
        {pendingDraft ? (
          <div
            style={{
              padding: 10,
              borderRadius: 8,
              background: "var(--ui-bg-secondary, #1c1c22)",
              border: "1px solid var(--ui-accent-primary, #3b82f6)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span style={{ color: "var(--ui-text-primary, #ececf1)", fontSize: 12, fontWeight: 600 }}>
                确认插入草稿（仅插入输入框，不自动发送）
              </span>
            </div>
            <pre
              style={{
                margin: 0,
                padding: 8,
                borderRadius: 6,
                background: "var(--ui-bg-primary, #141417)",
                border: "1px solid var(--ui-border-primary, rgba(128,128,140,0.3))",
                color: "var(--ui-text-primary, #ececf1)",
                fontSize: 11,
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
              }}
            >
              {pendingDraft.draftText.trim()}
            </pre>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmInsert()}
                style={{
                  padding: "6px 12px",
                  borderRadius: 6,
                  border: "none",
                  background: "var(--ui-accent-primary, #3b82f6)",
                  color: "#ffffff",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: submitting ? "wait" : "pointer",
                  opacity: submitting ? 0.6 : 1,
                }}
              >
                {submitting ? "插入中..." : "确认插入草稿"}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setPendingBoth(null)}
                style={{
                  padding: "6px 12px",
                  borderRadius: 6,
                  border: "1px solid var(--ui-border-primary, rgba(128,128,140,0.3))",
                  background: "var(--ui-bg-tertiary, #26262f)",
                  color: "var(--ui-text-primary, #ececf1)",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                取消
              </button>
            </div>
          </div>
        ) : null}

        {statusMessage ? (
          <div
            style={{
              fontSize: 12,
              color:
                statusMessage.kind === "ok"
                  ? "var(--ui-status-success, #22c55e)"
                  : statusMessage.kind === "err"
                    ? "var(--ui-status-danger, #ef4444)"
                    : "var(--ui-text-secondary, #9a9aa6)",
            }}
          >
            {statusMessage.text}
          </div>
        ) : null}

        {showSource ? (
          <div
            style={{
              padding: 10,
              borderRadius: 8,
              background: "var(--ui-bg-secondary, #1c1c22)",
              border: "1px solid var(--ui-border-primary, rgba(128,128,140,0.3))",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "var(--ui-text-secondary, #9a9aa6)", fontSize: 11, fontWeight: 600 }}>
                原始载荷（{payload.mode === "html" ? "HTML/SVG" : "Native JSON"}）
              </span>
              <HeaderBtn label="复制" onClick={() => void handleCopySource()} />
            </div>
            <pre
              style={{
                margin: 0,
                maxHeight: 220,
                overflow: "auto",
                color: "var(--ui-text-secondary, #9a9aa6)",
                fontSize: 11,
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
              }}
            >
              {getSourceText()}
            </pre>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function HeaderBtn({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        padding: "4px 8px",
        borderRadius: 6,
        border: "1px solid var(--ui-border-primary, rgba(128,128,140,0.3))",
        background: "var(--ui-bg-tertiary, #26262f)",
        color: "var(--ui-text-primary, #ececf1)",
        fontSize: 11,
        fontWeight: 500,
        cursor: "pointer",
      }}
    >
      {label}
    </button>
  );
}
