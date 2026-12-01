import { readFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");

const validatorOut = resolve(rootDir, "hermes/validator.mjs");
const desktopPluginOut = resolve(rootDir, "desktop/plugin.js");

mkdirSync(dirname(desktopPluginOut), { recursive: true });

// 1. Build self-contained Node ESM validator for Hermes backend plugin
await build({
  entryPoints: [resolve(__dirname, "validate-cli.ts")],
  outfile: validatorOut,
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  minify: false,
  banner: {
    js: "// Built from shared/ core by hermes/build.mjs — self-contained validator.",
  },
});

// 2. Build single-file ESM desktop/web plugin for HermesWeb & Android
await build({
  entryPoints: [resolve(__dirname, "web/index.tsx")],
  outfile: desktopPluginOut,
  bundle: true,
  treeShaking: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  jsx: "automatic",
  minify: true,
  external: ["@hermes/plugin-sdk", "react", "react/jsx-runtime"],
  banner: {
    js: "// Built from shared/ core by hermes/build.mjs — HermesWeb & Android Intelligent UI plugin.",
  },
});

// 3. Static self-audit against Hermes plugin_validate_desktop.py forbidden patterns & 512 KiB limit
const bundleSource = readFileSync(desktopPluginOut, "utf8");
const bundleBytes = Buffer.byteLength(bundleSource, "utf8");
if (bundleBytes > 480 * 1024) {
  throw new Error(`Hermes desktop plugin (${bundleBytes} bytes) exceeds 480 KiB safety budget (host limit 512 KiB).`);
}
const forbiddenChecks = [
  { name: "eval(", re: /(?<![\w$.])eval\(/ },
  { name: "new Function(", re: /\bnew\s+Function\(/ },
  { name: "<script literal", re: /<script\b/i },
  { name: "createElement('script')", re: /createElement\(\s*['"]script['"]\s*\)/ },
];

for (const check of forbiddenChecks) {
  if (check.re.test(bundleSource)) {
    throw new Error(`Hermes desktop bundle failed static audit: matched ${check.name}`);
  }
}

console.log(`Built Hermes validator: ${validatorOut}`);
console.log(`Built Hermes desktop plugin: ${desktopPluginOut} (${bundleSource.length} bytes)`);
