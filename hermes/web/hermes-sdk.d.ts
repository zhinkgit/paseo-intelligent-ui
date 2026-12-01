declare module "@hermes/plugin-sdk" {
  import type { ReactNode } from "react";

  export const TOOL_MEDIA_RENDERER_AREA: string;

  export interface ReadonlyAtom<T> {
    get(): T;
  }

  export interface WritableAtom<T> extends ReadonlyAtom<T> {
    set(value: T): void;
  }

  export function atom<T>(initial: T): WritableAtom<T>;
  export function useValue<T>(store: ReadonlyAtom<T>): T;

  export interface ToolMediaFile {
    path: string;
    name: string;
    kind: string;
    mime: string;
    resolveUrl: () => Promise<string>;
  }

  export interface ToolMediaRendererProps {
    file: ToolMediaFile;
    toolName: string;
    toolCallId: string;
    args: Readonly<Record<string, unknown>>;
    result: unknown;
    sessionId: null | string;
    fallback: ReactNode;
  }

  export interface PluginFocusedSessionOwner {
    connectionId: string;
    profile: string;
  }

  export const host: {
    state: {
      connectionId: ReadonlyAtom<null | string>;
      focusedSessionOwner: ReadonlyAtom<PluginFocusedSessionOwner | null>;
    };
    composer: {
      insertText(
        sessionId: null | string,
        text: string,
        opts?: { mode?: "block" | "inline" | "prefix" },
      ): Promise<boolean>;
    };
  };

  export function ListRow(props: {
    title: string;
    description?: string;
    action?: ReactNode;
  }): ReactNode;

  export function SegmentedControl<T extends string>(props: {
    value: T;
    options: ReadonlyArray<{ id: T; label: string }>;
    onChange(value: T): void;
  }): ReactNode;

  export interface HermesPluginContext {
    storage: {
      get<T>(key: string, fallback: T): T;
      set(key: string, value: unknown): void;
    };
    register(contribution: {
      id: string;
      area: string;
      order?: number;
      title?: string;
      data?: unknown;
      render?: () => ReactNode;
    }): () => void;
    registerSettingsPage?: (page: {
      id: string;
      title: string;
      icon?: string;
      render: () => ReactNode;
    }) => () => void;
  }
}
