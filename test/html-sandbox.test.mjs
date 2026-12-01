import assert from "node:assert/strict";
import test from "node:test";
import { buildStaticHtmlSrcDoc, validateStaticHtmlSnippet } from "../shared/html-sandbox.ts";

test("validateStaticHtmlSnippet parses and re-serializes safe HTML/SVG with inline whitelisted style", () => {
  const res = validateStaticHtmlSnippet(`
    <div class="card" style="padding: 12px; color: var(--paseo-fg)">
      <svg viewBox="0 0 100 40" role="img" aria-label="Chart">
        <rect x="0" y="0" width="100" height="40" fill="var(--paseo-accent)" />
        <text x="50" y="24" text-anchor="middle" fill="var(--paseo-fg)">A &amp; B</text>
      </svg>
      <details open><summary>More</summary><p class="muted">Safe text</p></details>
    </div>
  `);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.match(res.sanitizedHtml, /<svg viewBox="0 0 100 40"/);
    assert.match(res.sanitizedHtml, /A &amp; B/);
  }
});

test("validateStaticHtmlSnippet rejects <style>, comments, SVG namespace smuggling, malformed quotes, entities, and CSS escapes", () => {
  // Reject <style> blocks completely in v1
  assert.equal(validateStaticHtmlSnippet("<style>.x{color:red}</style><div>hi</div>").ok, false);
  // Reject SVG <style> smuggling
  assert.equal(validateStaticHtmlSnippet("<svg><style><a href='https://evil.test'>x</a></style></svg>").ok, false);
  // Reject HTML inside SVG namespace
  assert.equal(validateStaticHtmlSnippet("<svg><div>hi</div></svg>").ok, false);
  // Reject scripts, links, forms, foreignObject, comments
  assert.equal(validateStaticHtmlSnippet("<div><script>alert(1)</script></div>").ok, false);
  assert.equal(validateStaticHtmlSnippet('<a href="https://example.com">Link</a>').ok, false);
  assert.equal(validateStaticHtmlSnippet('<div onclick="alert(1)">Click</div>').ok, false);
  assert.equal(validateStaticHtmlSnippet("<form></form>").ok, false);
  assert.equal(validateStaticHtmlSnippet("<svg><foreignObject></foreignObject></svg>").ok, false);
  assert.equal(validateStaticHtmlSnippet("<!-- comment --><div>hi</div>").ok, false);
  // Reject CSS escapes, comments, url(), and non-paseo CSS vars
  assert.equal(validateStaticHtmlSnippet('<div style="background: \\75rl(https://evil.test)">x</div>').ok, false);
  assert.equal(validateStaticHtmlSnippet('<div style="color: /*x*/ red">x</div>').ok, false);
  assert.equal(validateStaticHtmlSnippet('<div style="color: var(--evil-var)">x</div>').ok, false);
  // Reject numeric/unsupported entities used for obfuscation
  assert.equal(validateStaticHtmlSnippet('<div style="background: &#117;rl(https://evil.test)">x</div>').ok, false);
  // Reject unquoted attrs, mismatched closing tags, and unclosed tags
  assert.equal(validateStaticHtmlSnippet("<div class=card>hi</div>").ok, false);
  assert.equal(validateStaticHtmlSnippet("<div><span>hi</div></span>").ok, false);
  assert.equal(validateStaticHtmlSnippet("<div>unclosed").ok, false);
  // Reject excessive nesting depth (> 12), including leaf elements at depth 13
  const deep = `${"<div>".repeat(14)}x${"</div>".repeat(14)}`;
  assert.equal(validateStaticHtmlSnippet(deep).ok, false);
  const deepLeaf = `${"<div>".repeat(12)}<br>${"</div>".repeat(12)}`;
  assert.equal(validateStaticHtmlSnippet(deepLeaf).ok, false);
  // Reject unclosed void start tag and extreme SVG scale
  assert.equal(validateStaticHtmlSnippet("<br").ok, false);
  assert.equal(validateStaticHtmlSnippet('<svg viewBox="0 0 100 100"><g transform="scale(9999)"></g></svg>').ok, false);
});

test("buildStaticHtmlSrcDoc injects strict zero-script CSP and whitelisted theme variables", () => {
  const doc = buildStaticHtmlSrcDoc("<div>Hello</div>", {
    surface0: "#111111",
    surface1: "#222222",
    surface2: "#333333",
    border: "#444444",
    foreground: "#ffffff",
    foregroundMuted: "#aaaaaa",
    accent: "url(javascript:alert(1))",
    accentForeground: "#ffffff",
    statusSuccess: "#22c55e",
    statusWarning: "#f59e0b",
    statusDanger: "#ef4444",
  });
  assert.match(doc, /Content-Security-Policy/);
  assert.match(doc, /default-src 'none'/);
  assert.doesNotMatch(doc, /javascript:/);
  assert.match(doc, /--paseo-accent: #3b82f6/);
});
