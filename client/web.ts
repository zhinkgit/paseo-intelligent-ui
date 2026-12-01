import React from "react";
import { Platform } from "react-native";
import { type ThemePalette, buildStaticHtmlSrcDoc } from "../shared/html-sandbox";

export interface StaticHtmlFrameProps {
  sanitizedHtml: string;
  title: string;
  height: number;
  colors: ThemePalette;
}

/**
 * Web-only zero-script sandboxed iframe renderer.
 * Must remain the only file referencing HTML element names; guarded by Platform.OS === "web".
 */
export function StaticHtmlFrame({
  sanitizedHtml,
  title,
  height,
  colors,
}: StaticHtmlFrameProps): React.ReactElement | null {
  if (Platform.OS !== "web") {
    return null;
  }

  const srcDoc = buildStaticHtmlSrcDoc(sanitizedHtml, colors);

  return React.createElement("iframe", {
    title,
    sandbox: "",
    srcDoc,
    referrerPolicy: "no-referrer",
    style: {
      width: "100%",
      height,
      border: "none",
      borderRadius: 8,
      display: "block",
      backgroundColor: colors.surface0,
    },
  });
}
