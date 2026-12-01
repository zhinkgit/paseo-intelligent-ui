import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const intelligentUiSettings = defineSettings({
  id: "intelligent-ui",
  scope: "host",
  version: 1,
  schema: z.object({
    enabled: z.boolean().default(true),
    maxInlineHeight: z.enum(["360", "480", "600", "720"]).default("480"),
  }),
});

export type IntelligentUiSettings = z.output<typeof intelligentUiSettings.schema>;
