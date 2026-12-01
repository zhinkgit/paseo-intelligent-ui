import { type PluginSurfaceProps, useSettings } from "@getpaseo/plugin/client";
import {
  Loading,
  ScrollView,
  SettingsCard,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@getpaseo/plugin/client/ui";
import { Text, View } from "react-native";
import { intelligentUiSettings } from "../shared/settings";

const HEIGHT_OPTIONS = [
  { label: "360 px（紧凑）", value: "360" },
  { label: "480 px（默认）", value: "480" },
  { label: "600 px（宽松）", value: "600" },
  { label: "720 px（大视图）", value: "720" },
] as const;

export function IntelligentUiSettingsScreen({ theme, layout }: PluginSurfaceProps) {
  const settings = useSettings(intelligentUiSettings);

  if (settings.status === "loading") {
    return <Loading />;
  }

  if (settings.status === "error" || settings.status === "invalid") {
    return (
      <View
        style={{
          flex: 1,
          padding: layout.compact ? 16 : 24,
          backgroundColor: theme.colors.surface0,
          gap: 8,
        }}
      >
        <Text style={{ color: theme.colors.statusDanger, fontSize: 14, fontWeight: "600" }}>
          无法加载 Intelligent UI 设置
        </Text>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
          {settings.error}
        </Text>
      </View>
    );
  }

  const { values, revision, saving, saveError } = settings;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
      contentContainerStyle={{ padding: layout.compact ? 16 : 24, gap: 16 }}
    >
      <SettingsSection title="Intelligent UI 工具注入">
        <SettingsCard>
          <SettingsSwitch
            label="启用 Intelligent UI 工具与提示词"
            hint="向交互式非后台 Agent 注入 render_intelligent_ui 工具。禁用后会立即拒绝已注入会话的工具调用；重新启用后，已打开会话需重开以重新注入工具与提示词。"
            value={values.enabled}
            disabled={saving}
            error={saveError}
            onValueChange={(nextEnabled) => {
              void settings.save({ ...values, enabled: nextEnabled }, revision);
            }}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="展示与安全边界">
        <SettingsCard>
          <SettingsSelect
            label="内联静态 HTML 视图最大高度"
            hint="仅影响聊天时间线中的内联 HTML/SVG 卡片高度；点击“在舞台打开”或“弹窗放大”可使用更大视图。"
            value={values.maxInlineHeight}
            options={HEIGHT_OPTIONS}
            disabled={saving}
            onValueChange={(nextHeight) => {
              void settings.save({ ...values, maxInlineHeight: nextHeight }, revision);
            }}
          />
          <SettingsRow
            label="安全策略说明"
            hint="Native 交互按钮始终先在卡片外层冻结预览，经手动确认后仅插入草稿不自动发送；HTML 模式固定为零脚本白名单静态预览（sandbox=''），移动端自动降级为摘要与源码复制。"
          />
        </SettingsCard>
      </SettingsSection>
    </ScrollView>
  );
}
