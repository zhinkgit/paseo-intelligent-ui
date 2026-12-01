import {
  type HermesPluginContext,
  ListRow,
  SegmentedControl,
  TOOL_MEDIA_RENDERER_AREA,
  type ToolMediaRendererProps,
  atom,
  useValue,
} from "@hermes/plugin-sdk";
import { TOOL_NAME } from "../../shared/constants";
import { HERMES_PLUGIN_ID } from "../envelope";
import { HermesIntelligentUiSlot } from "./widget-card";

type HeightOption = "360" | "480" | "600" | "720";

const DEFAULTS: { maxInlineHeight: HeightOption } = {
  maxInlineHeight: "480",
};

const HEIGHT_OPTIONS: ReadonlyArray<{ id: HeightOption; label: string }> = [
  { id: "360", label: "360px" },
  { id: "480", label: "480px" },
  { id: "600", label: "600px" },
  { id: "720", label: "720px" },
];

export default {
  id: HERMES_PLUGIN_ID,
  name: "Intelligent UI",
  register(ctx: HermesPluginContext) {
    const saved = ctx.storage.get("prefs", DEFAULTS);
    const prefs = atom<{ maxInlineHeight: HeightOption }>({
      maxInlineHeight: HEIGHT_OPTIONS.some((o) => o.id === saved?.maxInlineHeight)
        ? saved.maxInlineHeight
        : DEFAULTS.maxInlineHeight,
    });

    const updatePrefs = (patch: Partial<{ maxInlineHeight: HeightOption }>) => {
      const next = { ...prefs.get(), ...patch };
      prefs.set(next);
      ctx.storage.set("prefs", next);
    };

    ctx.register({
      id: "intelligent-ui-media-renderer",
      area: TOOL_MEDIA_RENDERER_AREA,
      order: 10,
      data: {
        tools: [TOOL_NAME],
        render: (props: ToolMediaRendererProps) => (
          <HermesIntelligentUiSlot {...props} prefs={prefs} />
        ),
      },
    });

    ctx.registerSettingsPage?.({
      id: "settings",
      title: "Intelligent UI",
      icon: "sparkles",
      render: function IntelligentUiSettings() {
        const current = useValue(prefs);
        return (
          <div>
            <ListRow
              title="内联静态 HTML 视图最大高度"
              description="仅影响聊天流中的零脚本 HTML/SVG 卡片高度；点击卡片右上角“放大”可展开。"
              action={
                <SegmentedControl
                  value={current.maxInlineHeight}
                  options={HEIGHT_OPTIONS}
                  onChange={(value) => updatePrefs({ maxInlineHeight: value })}
                />
              }
            />
            <ListRow
              title="安全与跨端策略"
              description="13 类 Native 组件在 HermesWeb 与 Android 端原生渲染；Action 始终冻结草稿预览，手动确认后仅插入输入框，不自动发送。"
            />
          </div>
        );
      },
    });
  },
};
