import { LIMITS } from "./constants";

export interface ThemePalette {
  surface0: string;
  surface1: string;
  surface2: string;
  border: string;
  foreground: string;
  foregroundMuted: string;
  accent: string;
  accentForeground: string;
  statusSuccess: string;
  statusWarning: string;
  statusDanger: string;
}

const MAX_AST_NODES = 250;
const MAX_AST_DEPTH = 12;
const MAX_SVG_PATH_LENGTH = 1000;
const MAX_SVG_POINTS_LENGTH = 600;
const MAX_ATTR_VALUE_LENGTH = 400;

const HTML_TAGS = new Set([
  "div",
  "span",
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "section",
  "article",
  "header",
  "footer",
  "main",
  "aside",
  "figure",
  "figcaption",
  "ul",
  "ol",
  "li",
  "dl",
  "dt",
  "dd",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "pre",
  "code",
  "blockquote",
  "hr",
  "br",
  "strong",
  "em",
  "b",
  "i",
  "small",
  "mark",
  "details",
  "summary",
]);

const HTML_VOID_TAGS = new Set(["br", "hr"]);

const SVG_TAGS = new Set([
  "svg",
  "g",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "defs",
  "lineargradient",
  "radialgradient",
  "stop",
  "title",
  "desc",
]);

const SVG_CANONICAL_TAG: Record<string, string> = {
  lineargradient: "linearGradient",
  radialgradient: "radialGradient",
};

const SVG_CANONICAL_ATTR: Record<string, string> = {
  viewbox: "viewBox",
};

const ALLOWED_CSS_PROPS = new Set([
  "display",
  "flex",
  "flex-direction",
  "flex-wrap",
  "gap",
  "row-gap",
  "column-gap",
  "align-items",
  "justify-content",
  "grid-template-columns",
  "padding",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "margin",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "width",
  "max-width",
  "min-width",
  "height",
  "min-height",
  "max-height",
  "border",
  "border-top",
  "border-right",
  "border-bottom",
  "border-left",
  "border-radius",
  "background",
  "background-color",
  "color",
  "font-size",
  "font-weight",
  "font-family",
  "text-align",
  "line-height",
  "opacity",
  "overflow",
]);

const SAFE_CLASS_RE = /^[a-zA-Z0-9 _-]{1,120}$/;
const SAFE_ID_RE = /^[a-zA-Z_][a-zA-Z0-9_-]{0,48}$/;
const SAFE_CSS_VALUE_RE = /^[a-zA-Z0-9#%.,()+\-/\s_'"°]+$/;
const SAFE_NUMBER_OR_DIM_RE = /^[+-]?(\d+(\.\d+)?|\.\d+)(%|px|em|rem)?$/;
const SAFE_VIEWBOX_RE = /^[+-]?\d+(\.\d+)?([,\s]+[+-]?\d+(\.\d+)?){3}$/;
const SAFE_SVG_PATH_RE = /^[0-9eE.,\s+\-MmLlHhVvCcSsQqTtAaZz]+$/;
const SAFE_SVG_POINTS_RE = /^[0-9eE.,\s+\-]+$/;
const SAFE_SVG_COLOR_RE =
  /^(none|currentColor|transparent|#[0-9a-fA-F]{3,8}|rgba?\([0-9.,%\s]+\)|hsla?\([0-9.,%\s]+\)|var\(--paseo-[a-z0-9-]+\)|[a-zA-Z]{3,20})$/;
const SAFE_SVG_TRANSFORM_RE =
  /^((translate|scale|rotate)\(\s*[+-]?(\d+(\.\d+)?|\.\d+)(\s*,\s*[+-]?(\d+(\.\d+)?|\.\d+)){0,2}\s*\)\s*)+$/;
const SAFE_TEXT_ANCHOR_RE = /^(start|middle|end)$/;
const SAFE_BASELINE_RE = /^(auto|middle|central|hanging|alphabetic)$/;
const SAFE_LINECAP_RE = /^(butt|round|square)$/;
const SAFE_LINEJOIN_RE = /^(miter|round|bevel)$/;
const SAFE_DASHARRAY_RE = /^(none|[0-9.,\s]+)$/;
const SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,%\s]+\)|hsla?\([0-9.,%\s]+\)|[a-zA-Z]{3,20})$/;

interface AstElement {
  kind: "element";
  ns: "html" | "svg";
  tag: string;
  attrs: Array<[string, string]>;
  children: AstNode[];
}

interface AstText {
  kind: "text";
  value: string;
}

type AstNode = AstElement | AstText;

function decodeSafeEntities(input: string): { ok: true; value: string } | { ok: false; reason: string } {
  let out = "";
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch !== "&") {
      out += ch;
      i += 1;
      continue;
    }
    const semi = input.indexOf(";", i + 1);
    if (semi === -1 || semi - i > 10) {
      return { ok: false, reason: "Malformed or unsupported character entity." };
    }
    const entity = input.slice(i + 1, semi);
    switch (entity) {
      case "amp":
        out += "&";
        break;
      case "lt":
        out += "<";
        break;
      case "gt":
        out += ">";
        break;
      case "quot":
        out += '"';
        break;
      case "#39":
      case "apos":
        out += "'";
        break;
      case "nbsp":
        out += " ";
        break;
      default:
        return { ok: false, reason: `Unsupported character entity "&${entity};".` };
    }
    i = semi + 1;
  }
  return { ok: true, value: out };
}

function escapeHtmlText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeHtmlAttr(value: string): string {
  return escapeHtmlText(value).replace(/"/g, "&quot;");
}

function validateInlineStyle(
  rawStyle: string,
  budget: { cssLength: number },
): { ok: true; value: string } | { ok: false; reason: string } {
  budget.cssLength += rawStyle.length;
  if (budget.cssLength > LIMITS.maxCssLength) {
    return { ok: false, reason: "Total inline CSS exceeds maximum allowed size." };
  }
  if (
    rawStyle.includes("\\") ||
    rawStyle.includes("/*") ||
    rawStyle.includes("*/") ||
    rawStyle.includes("{") ||
    rawStyle.includes("}") ||
    rawStyle.includes("@")
  ) {
    return { ok: false, reason: "Disallowed CSS syntax in style attribute." };
  }

  const normalizedDecls: string[] = [];
  for (const part of rawStyle.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const colon = trimmed.indexOf(":");
    if (colon <= 0) {
      return { ok: false, reason: "Invalid CSS declaration in style attribute." };
    }
    const prop = trimmed.slice(0, colon).trim().toLowerCase();
    const val = trimmed.slice(colon + 1).trim();
    if (!ALLOWED_CSS_PROPS.has(prop)) {
      return { ok: false, reason: `Disallowed CSS property "${prop}".` };
    }
    const lowerVal = val.toLowerCase();
    if (
      !val ||
      val.length > 160 ||
      !SAFE_CSS_VALUE_RE.test(val) ||
      lowerVal.includes("url(") ||
      lowerVal.includes("expression(") ||
      lowerVal.includes("javascript:") ||
      lowerVal.includes("image-set(")
    ) {
      return { ok: false, reason: `Disallowed CSS value for "${prop}".` };
    }
    // Any var(...) must only reference --paseo-* variables
    const varMatches = val.matchAll(/var\(\s*([^)]+)\)/gi);
    for (const m of varMatches) {
      const inner = (m[1] ?? "").trim();
      if (!/^--paseo-[a-z0-9-]+$/.test(inner)) {
        return { ok: false, reason: `Disallowed CSS variable "${inner}".` };
      }
    }
    normalizedDecls.push(`${prop}: ${val}`);
  }

  return { ok: true, value: normalizedDecls.join("; ") };
}

function validateAttribute(
  ns: "html" | "svg",
  tag: string,
  rawName: string,
  rawValue: string,
  budget: { cssLength: number },
): { ok: true; name: string; value: string } | { ok: false; reason: string } {
  const name = rawName.toLowerCase();
  if (rawValue.length > MAX_ATTR_VALUE_LENGTH && !(ns === "svg" && (name === "d" || name === "points"))) {
    return { ok: false, reason: `Attribute "${name}" exceeds maximum length.` };
  }

  const decoded = decodeSafeEntities(rawValue);
  if (!decoded.ok) return decoded;
  const val = decoded.value.trim();

  if (ns === "html") {
    if (name === "class") {
      if (!SAFE_CLASS_RE.test(val)) return { ok: false, reason: "Invalid class attribute." };
      return { ok: true, name: "class", value: val };
    }
    if (name === "style") {
      const css = validateInlineStyle(val, budget);
      if (!css.ok) return css;
      return { ok: true, name: "style", value: css.value };
    }
    if (name === "open" && tag === "details") {
      return { ok: true, name: "open", value: "" };
    }
    if ((name === "colspan" || name === "rowspan") && (tag === "td" || tag === "th")) {
      if (!/^[1-9]\d?$/.test(val)) return { ok: false, reason: `Invalid ${name} value.` };
      return { ok: true, name, value: val };
    }
    if (name === "role") {
      if (!/^[a-z]{2,24}$/.test(val)) return { ok: false, reason: "Invalid role attribute." };
      return { ok: true, name: "role", value: val };
    }
    if (name === "aria-label") {
      if (val.length > 120) return { ok: false, reason: "aria-label too long." };
      return { ok: true, name: "aria-label", value: val };
    }
    return { ok: false, reason: `Disallowed HTML attribute "${name}" on <${tag}>.` };
  }

  // SVG namespace attribute whitelist
  const canonicalName = SVG_CANONICAL_ATTR[name] ?? name;
  switch (name) {
    case "viewbox":
      if (tag !== "svg" || !SAFE_VIEWBOX_RE.test(val)) {
        return { ok: false, reason: "Invalid SVG viewBox attribute." };
      }
      return { ok: true, name: canonicalName, value: val };
    case "width":
    case "height":
    case "x":
    case "y":
    case "x1":
    case "y1":
    case "x2":
    case "y2":
    case "cx":
    case "cy":
    case "r":
    case "rx":
    case "ry":
    case "dx":
    case "dy":
    case "stroke-width":
    case "font-size":
    case "offset": {
      if (!SAFE_NUMBER_OR_DIM_RE.test(val)) {
        return { ok: false, reason: `Invalid SVG numeric attribute "${name}".` };
      }
      const num = parseFloat(val);
      if (!Number.isFinite(num) || Math.abs(num) > 10_000) {
        return { ok: false, reason: `SVG numeric attribute "${name}" out of safe bounds.` };
      }
      return { ok: true, name: canonicalName, value: val };
    }
    case "opacity":
    case "fill-opacity":
    case "stroke-opacity":
    case "stop-opacity": {
      const n = Number(val);
      if (!Number.isFinite(n) || n < 0 || n > 1) {
        return { ok: false, reason: `Invalid SVG opacity "${name}".` };
      }
      return { ok: true, name: canonicalName, value: String(n) };
    }
    case "fill":
    case "stroke":
    case "stop-color":
      if (!SAFE_SVG_COLOR_RE.test(val)) {
        return { ok: false, reason: `Invalid SVG color "${name}".` };
      }
      return { ok: true, name: canonicalName, value: val };
    case "d":
      if (val.length > MAX_SVG_PATH_LENGTH || !SAFE_SVG_PATH_RE.test(val)) {
        return { ok: false, reason: "Invalid or oversized SVG path data." };
      }
      return { ok: true, name: "d", value: val };
    case "points":
      if (val.length > MAX_SVG_POINTS_LENGTH || !SAFE_SVG_POINTS_RE.test(val)) {
        return { ok: false, reason: "Invalid or oversized SVG points attribute." };
      }
      return { ok: true, name: "points", value: val };
    case "font-weight":
      if (!/^(normal|bold|[1-9]00)$/.test(val)) {
        return { ok: false, reason: "Invalid SVG font-weight." };
      }
      return { ok: true, name: "font-weight", value: val };
    case "text-anchor":
      if (!SAFE_TEXT_ANCHOR_RE.test(val)) return { ok: false, reason: "Invalid text-anchor." };
      return { ok: true, name: "text-anchor", value: val };
    case "dominant-baseline":
      if (!SAFE_BASELINE_RE.test(val)) return { ok: false, reason: "Invalid dominant-baseline." };
      return { ok: true, name: "dominant-baseline", value: val };
    case "stroke-linecap":
      if (!SAFE_LINECAP_RE.test(val)) return { ok: false, reason: "Invalid stroke-linecap." };
      return { ok: true, name: "stroke-linecap", value: val };
    case "stroke-linejoin":
      if (!SAFE_LINEJOIN_RE.test(val)) return { ok: false, reason: "Invalid stroke-linejoin." };
      return { ok: true, name: "stroke-linejoin", value: val };
    case "stroke-dasharray":
      if (!SAFE_DASHARRAY_RE.test(val)) return { ok: false, reason: "Invalid stroke-dasharray." };
      return { ok: true, name: "stroke-dasharray", value: val };
    case "transform": {
      if (!SAFE_SVG_TRANSFORM_RE.test(val)) return { ok: false, reason: "Invalid SVG transform." };
      const fnRe = /(translate|scale|rotate)\(([^)]+)\)/g;
      let fnMatch: RegExpExecArray | null;
      while ((fnMatch = fnRe.exec(val)) !== null) {
        const fnName = fnMatch[1];
        const nums = fnMatch[2].split(",").map((s) => Number(s.trim()));
        for (const n of nums) {
          if (!Number.isFinite(n)) return { ok: false, reason: "Invalid SVG transform value." };
          if (fnName === "scale" && Math.abs(n) > 20) {
            return { ok: false, reason: "SVG scale factor exceeds safe limit." };
          }
          if (fnName !== "scale" && Math.abs(n) > 10_000) {
            return { ok: false, reason: "SVG transform parameter exceeds safe limit." };
          }
        }
      }
      return { ok: true, name: "transform", value: val };
    }
    case "id":
      if (!SAFE_ID_RE.test(val)) return { ok: false, reason: "Invalid SVG id." };
      return { ok: true, name: "id", value: val };
    case "role":
      if (!/^[a-z]{2,24}$/.test(val)) return { ok: false, reason: "Invalid SVG role." };
      return { ok: true, name: "role", value: val };
    case "aria-label":
      if (val.length > 120) return { ok: false, reason: "SVG aria-label too long." };
      return { ok: true, name: "aria-label", value: val };
    default:
      return { ok: false, reason: `Disallowed SVG attribute "${name}" on <${tag}>.` };
  }
}

function serializeAst(nodes: AstNode[]): string {
  let out = "";
  for (const node of nodes) {
    if (node.kind === "text") {
      out += escapeHtmlText(node.value);
      continue;
    }
    const tag = node.ns === "svg" ? (SVG_CANONICAL_TAG[node.tag] ?? node.tag) : node.tag;
    const attrText = node.attrs
      .map(([k, v]) => (v === "" && k === "open" ? " open" : ` ${k}="${escapeHtmlAttr(v)}"`))
      .join("");
    if (node.ns === "html" && HTML_VOID_TAGS.has(node.tag)) {
      out += `<${tag}${attrText}>`;
    } else if (node.ns === "svg" && node.children.length === 0) {
      out += `<${tag}${attrText} />`;
    } else {
      out += `<${tag}${attrText}>${serializeAst(node.children)}</${tag}>`;
    }
  }
  return out;
}

export type HtmlValidationResult =
  | { ok: true; sanitizedHtml: string; tagCount: number }
  | { ok: false; reason: string };

/**
 * Strictly parses an HTML/SVG fragment into a namespace-aware AST, validates every
 * tag, attribute, and inline CSS property against strict whitelists, and re-serializes
 * from the validated AST so the browser never parses unvalidated raw markup.
 */
export function validateStaticHtmlSnippet(raw: string): HtmlValidationResult {
  const input = raw.trim();
  if (!input) {
    return { ok: false, reason: "HTML content is empty." };
  }
  if (input.length > LIMITS.maxHtmlCodeLength) {
    return { ok: false, reason: `HTML content exceeds ${LIMITS.maxHtmlCodeLength} characters.` };
  }

  const rootChildren: AstNode[] = [];
  const stack: AstElement[] = [];
  const budget = { cssLength: 0 };
  let nodeCount = 0;
  let pos = 0;

  const currentChildren = () => (stack.length > 0 ? stack[stack.length - 1].children : rootChildren);
  const currentNs = (): "html" | "svg" => (stack.length > 0 ? stack[stack.length - 1].ns : "html");

  const skipWs = () => {
    while (pos < input.length && /\s/.test(input[pos])) pos += 1;
  };

  while (pos < input.length) {
    const ch = input[pos];
    if (ch !== "<") {
      const nextLt = input.indexOf("<", pos);
      const end = nextLt === -1 ? input.length : nextLt;
      const textChunk = input.slice(pos, end);
      if (textChunk.includes(">")) {
        return { ok: false, reason: 'Unescaped ">" character in text content.' };
      }
      const decoded = decodeSafeEntities(textChunk);
      if (!decoded.ok) return decoded;
      currentChildren().push({ kind: "text", value: decoded.value });
      pos = end;
      continue;
    }

    // Reject comments, DOCTYPE, CDATA, processing instructions
    if (input.startsWith("<!--", pos)) {
      return { ok: false, reason: "HTML comments are not allowed in restricted static preview." };
    }
    if (input[pos + 1] === "!" || input[pos + 1] === "?") {
      return { ok: false, reason: "DOCTYPE, CDATA, and XML instructions are not allowed." };
    }

    // Closing tag
    if (input[pos + 1] === "/") {
      pos += 2;
      const nameStart = pos;
      while (pos < input.length && /[a-zA-Z0-9-]/.test(input[pos])) pos += 1;
      const closeName = input.slice(nameStart, pos).toLowerCase();
      skipWs();
      if (!closeName || input[pos] !== ">") {
        return { ok: false, reason: "Malformed closing tag." };
      }
      pos += 1;

      const top = stack.pop();
      if (!top || top.tag !== closeName) {
        return { ok: false, reason: `Mismatched closing tag </${closeName}>.` };
      }
      continue;
    }

    // Opening tag
    pos += 1;
    const nameStart = pos;
    while (pos < input.length && /[a-zA-Z0-9-]/.test(input[pos])) pos += 1;
    const tagName = input.slice(nameStart, pos).toLowerCase();
    if (!tagName) {
      return { ok: false, reason: "Malformed opening tag." };
    }

    const parentNs = currentNs();
    let ns: "html" | "svg";
    if (parentNs === "svg") {
      if (!SVG_TAGS.has(tagName) || tagName === "svg") {
        return { ok: false, reason: `Disallowed tag <${tagName}> inside SVG namespace.` };
      }
      ns = "svg";
    } else if (tagName === "svg") {
      ns = "svg";
    } else if (HTML_TAGS.has(tagName)) {
      ns = "html";
    } else {
      return { ok: false, reason: `Disallowed tag <${tagName}> in restricted static preview.` };
    }

    nodeCount += 1;
    if (nodeCount > MAX_AST_NODES) {
      return { ok: false, reason: `HTML exceeds maximum of ${MAX_AST_NODES} elements.` };
    }

    const attrs: Array<[string, string]> = [];
    const seenAttrs = new Set<string>();
    let selfClosing = false;
    let tagClosed = false;

    while (pos < input.length) {
      skipWs();
      if (pos >= input.length) {
        return { ok: false, reason: `Unclosed opening tag <${tagName}>.` };
      }
      if (input[pos] === ">") {
        pos += 1;
        tagClosed = true;
        break;
      }
      if (input[pos] === "/" && input[pos + 1] === ">") {
        selfClosing = true;
        pos += 2;
        tagClosed = true;
        break;
      }

      const attrStart = pos;
      while (pos < input.length && /[a-zA-Z0-9_-]/.test(input[pos])) pos += 1;
      const attrName = input.slice(attrStart, pos);
      if (!attrName) {
        return { ok: false, reason: `Malformed attribute on <${tagName}>.` };
      }

      skipWs();
      let attrValue = "";
      if (input[pos] === "=") {
        pos += 1;
        skipWs();
        const quote = input[pos];
        if (quote !== '"' && quote !== "'") {
          return { ok: false, reason: `Attribute "${attrName}" must use quoted values.` };
        }
        pos += 1;
        const valStart = pos;
        const valEnd = input.indexOf(quote, valStart);
        if (valEnd === -1) {
          return { ok: false, reason: `Unterminated attribute quote for "${attrName}".` };
        }
        attrValue = input.slice(valStart, valEnd);
        pos = valEnd + 1;
      }

      const checked = validateAttribute(ns, tagName, attrName, attrValue, budget);
      if (!checked.ok) return checked;
      if (seenAttrs.has(checked.name)) {
        return { ok: false, reason: `Duplicate attribute "${checked.name}" on <${tagName}>.` };
      }
      seenAttrs.add(checked.name);
      attrs.push([checked.name, checked.value]);
    }

    if (!tagClosed) {
      return { ok: false, reason: `Unclosed opening tag <${tagName}>.` };
    }

    if (stack.length + 1 > MAX_AST_DEPTH) {
      return { ok: false, reason: `HTML nesting exceeds maximum depth of ${MAX_AST_DEPTH}.` };
    }

    const elem: AstElement = { kind: "element", ns, tag: tagName, attrs, children: [] };
    currentChildren().push(elem);

    const isVoid = ns === "html" && HTML_VOID_TAGS.has(tagName);
    if (!selfClosing && !isVoid) {
      stack.push(elem);
    }
  }

  if (stack.length > 0) {
    return { ok: false, reason: `Unclosed tag <${stack[stack.length - 1].tag}>.` };
  }

  return {
    ok: true,
    sanitizedHtml: serializeAst(rootChildren),
    tagCount: nodeCount,
  };
}

function safeColor(color: string, fallback: string): string {
  return SAFE_COLOR_RE.test(color.trim()) ? color.trim() : fallback;
}

export function buildStaticHtmlSrcDoc(sanitizedHtml: string, colors: ThemePalette): string {
  const vars = [
    `--paseo-surface0: ${safeColor(colors.surface0, "#111111")}`,
    `--paseo-surface1: ${safeColor(colors.surface1, "#1a1a1a")}`,
    `--paseo-surface2: ${safeColor(colors.surface2, "#242424")}`,
    `--paseo-border: ${safeColor(colors.border, "#333333")}`,
    `--paseo-fg: ${safeColor(colors.foreground, "#eeeeee")}`,
    `--paseo-fg-muted: ${safeColor(colors.foregroundMuted, "#999999")}`,
    `--paseo-accent: ${safeColor(colors.accent, "#3b82f6")}`,
    `--paseo-accent-fg: ${safeColor(colors.accentForeground, "#ffffff")}`,
    `--paseo-success: ${safeColor(colors.statusSuccess, "#22c55e")}`,
    `--paseo-warning: ${safeColor(colors.statusWarning, "#f59e0b")}`,
    `--paseo-danger: ${safeColor(colors.statusDanger, "#ef4444")}`,
  ].join("; ");

  return [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; font-src data:; form-action \'none\';">',
    "<style>",
    `:root { ${vars}; color-scheme: dark light; }`,
    "* { box-sizing: border-box; }",
    "html, body { margin: 0; padding: 12px; background: var(--paseo-surface0); color: var(--paseo-fg); font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 13px; line-height: 1.5; }",
    "svg { max-width: 100%; height: auto; display: block; }",
    "table { border-collapse: collapse; width: 100%; }",
    "th, td { border: 1px solid var(--paseo-border); padding: 6px 8px; text-align: left; }",
    "th { background: var(--paseo-surface1); color: var(--paseo-fg-muted); font-weight: 600; }",
    "details { border: 1px solid var(--paseo-border); border-radius: 8px; padding: 8px 10px; background: var(--paseo-surface1); margin-bottom: 8px; }",
    "summary { cursor: pointer; font-weight: 600; }",
    ".card { background: var(--paseo-surface1); border: 1px solid var(--paseo-border); border-radius: 10px; padding: 12px; }",
    ".badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; background: var(--paseo-surface2); color: var(--paseo-accent); border: 1px solid var(--paseo-border); }",
    ".stack { display: flex; flex-direction: column; gap: 10px; }",
    ".row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }",
    ".muted { color: var(--paseo-fg-muted); font-size: 12px; }",
    "</style>",
    "</head>",
    "<body>",
    sanitizedHtml,
    "</body>",
    "</html>",
  ].join("\n");
}
