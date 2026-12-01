import { useMemo, useSyncExternalStore } from "react";
import { type ScalarValue, type StateRecord, createSafeDict, isForbiddenKey } from "../shared/expr";
import type { IntelligentUiPayload } from "../shared/schema";

export interface SelectedStageEntry {
  widgetId: string;
  payload: IntelligentUiPayload;
}

const MAX_CACHED_STATES = 100;
const widgetStates = new Map<string, StateRecord>();
const subscriberCounts = new Map<string, number>();
const selectedStageEntries = new Map<string, SelectedStageEntry>();
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribeAll(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function evictUnsubscribedIfNeeded() {
  if (widgetStates.size <= MAX_CACHED_STATES) return;
  for (const key of widgetStates.keys()) {
    if (widgetStates.size <= MAX_CACHED_STATES) break;
    if ((subscriberCounts.get(key) ?? 0) === 0) {
      widgetStates.delete(key);
    }
  }
}

function setBoundedWidgetState(scopeKey: string, state: StateRecord) {
  if (widgetStates.has(scopeKey)) {
    widgetStates.delete(scopeKey);
  }
  widgetStates.set(scopeKey, state);
  evictUnsubscribedIfNeeded();
}

export function makeWidgetScopeKey(hostId: string, agentId: string, widgetId: string): string {
  return `${hostId}::${agentId}::${widgetId}`;
}

export function makeAgentScopeKey(hostId: string, agentId: string): string {
  return `${hostId}::${agentId}`;
}

/** Pure read helper for React snapshots: never mutates or evicts the store. */
export function readWidgetStateSnapshot(scopeKey: string, fallback: StateRecord): StateRecord {
  return widgetStates.get(scopeKey) ?? fallback;
}

export function updateWidgetStateKey(
  scopeKey: string,
  initialState: StateRecord | undefined,
  key: string,
  value: ScalarValue,
): void {
  if (isForbiddenKey(key)) return;
  const current = widgetStates.get(scopeKey) ?? createSafeDict(initialState);
  const next = createSafeDict(current);
  next[key] = value;
  setBoundedWidgetState(scopeKey, next);
  notify();
}

export function resetWidgetState(scopeKey: string, initialState?: StateRecord): void {
  setBoundedWidgetState(scopeKey, createSafeDict(initialState));
  notify();
}

export function useWidgetState(scopeKey: string, initialState?: StateRecord): StateRecord {
  const fallback = useMemo(() => createSafeDict(initialState), [initialState]);

  const subscribe = useMemo(
    () => (listener: () => void) => {
      subscriberCounts.set(scopeKey, (subscriberCounts.get(scopeKey) ?? 0) + 1);
      const unsub = subscribeAll(listener);
      return () => {
        unsub();
        const nextCount = (subscriberCounts.get(scopeKey) ?? 1) - 1;
        if (nextCount <= 0) {
          subscriberCounts.delete(scopeKey);
          evictUnsubscribedIfNeeded();
        } else {
          subscriberCounts.set(scopeKey, nextCount);
        }
      };
    },
    [scopeKey],
  );

  return useSyncExternalStore(
    subscribe,
    () => readWidgetStateSnapshot(scopeKey, fallback),
    () => readWidgetStateSnapshot(scopeKey, fallback),
  );
}

export function setSelectedStageWidget(
  hostId: string,
  agentId: string,
  entry: SelectedStageEntry,
): void {
  selectedStageEntries.set(makeAgentScopeKey(hostId, agentId), entry);
  notify();
}

export function clearSelectedStageWidget(hostId: string, agentId: string): void {
  const key = makeAgentScopeKey(hostId, agentId);
  if (selectedStageEntries.delete(key)) {
    notify();
  }
}

export function useSelectedStageWidget(
  hostId: string,
  agentId: string,
): SelectedStageEntry | undefined {
  const key = makeAgentScopeKey(hostId, agentId);
  return useSyncExternalStore(
    subscribeAll,
    () => selectedStageEntries.get(key),
    () => selectedStageEntries.get(key),
  );
}

export function clearStore(): void {
  widgetStates.clear();
  subscriberCounts.clear();
  selectedStageEntries.clear();
  notify();
}
