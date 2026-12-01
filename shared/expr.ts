import { FORBIDDEN_KEYS, LIMITS } from "./constants";

export type ScalarValue = string | number | boolean;
export type StateRecord = Record<string, ScalarValue>;

export function isForbiddenKey(key: string): boolean {
  return FORBIDDEN_KEYS.has(key);
}

export function createSafeDict<T>(source?: Record<string, T>): Record<string, T> {
  const dict = Object.create(null) as Record<string, T>;
  if (!source) return dict;
  for (const key of Object.keys(source)) {
    if (!isForbiddenKey(key)) {
      dict[key] = source[key];
    }
  }
  return dict;
}

export function hasOwnKey(obj: Record<string, unknown>, key: string): boolean {
  return !isForbiddenKey(key) && Object.prototype.hasOwnProperty.call(obj, key);
}

type Token =
  | { type: "number"; value: number }
  | { type: "ident"; value: string }
  | { type: "op"; value: "+" | "-" | "*" | "/" }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "comma" };

export type FormulaResult =
  | { ok: true; value: number }
  | { ok: false; error: string };

const ALLOWED_FUNCTIONS = new Set(["round", "floor", "ceil", "min", "max", "abs"]);

function tokenize(expr: string): { ok: true; tokens: Token[] } | { ok: false; error: string } {
  if (expr.length > LIMITS.maxFormulaLength) {
    return { ok: false, error: "Formula exceeds maximum length." };
  }
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      i += 1;
      continue;
    }
    if (tokens.length >= LIMITS.maxFormulaTokens) {
      return { ok: false, error: "Formula exceeds maximum token count." };
    }
    if (ch >= "0" && ch <= "9" || (ch === "." && i + 1 < expr.length && expr[i + 1] >= "0" && expr[i + 1] <= "9")) {
      let start = i;
      let hasDot = false;
      while (i < expr.length) {
        const c = expr[i];
        if (c >= "0" && c <= "9") {
          i += 1;
        } else if (c === "." && !hasDot) {
          hasDot = true;
          i += 1;
        } else {
          break;
        }
      }
      const num = Number(expr.slice(start, i));
      if (!Number.isFinite(num)) {
        return { ok: false, error: "Invalid numeric literal." };
      }
      tokens.push({ type: "number", value: num });
      continue;
    }
    if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_") {
      const start = i;
      i += 1;
      while (i < expr.length) {
        const c = expr[i];
        if (
          (c >= "a" && c <= "z") ||
          (c >= "A" && c <= "Z") ||
          (c >= "0" && c <= "9") ||
          c === "_"
        ) {
          i += 1;
        } else {
          break;
        }
      }
      const ident = expr.slice(start, i);
      if (isForbiddenKey(ident)) {
        return { ok: false, error: `Forbidden identifier "${ident}".` };
      }
      tokens.push({ type: "ident", value: ident });
      continue;
    }
    if (ch === "+" || ch === "-" || ch === "*" || ch === "/") {
      tokens.push({ type: "op", value: ch });
      i += 1;
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i += 1;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i += 1;
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "comma" });
      i += 1;
      continue;
    }
    return { ok: false, error: `Unexpected character "${ch}".` };
  }
  if (tokens.length === 0) {
    return { ok: false, error: "Empty formula." };
  }
  return { ok: true, tokens };
}

export function evaluateFormula(expr: string, state: StateRecord): FormulaResult {
  const tok = tokenize(expr);
  if (!tok.ok) return tok;

  const tokens = tok.tokens;
  let pos = 0;
  let steps = 0;

  const tick = () => {
    steps += 1;
    if (steps > LIMITS.maxFormulaSteps) {
      throw new Error("Formula evaluation exceeded step limit.");
    }
  };

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token | undefined => tokens[pos++];

  const parseExpression = (depth: number): number => {
    if (depth > LIMITS.maxFormulaDepth) {
      throw new Error("Formula exceeds maximum nesting depth.");
    }
    let left = parseTerm(depth);
    while (true) {
      const next = peek();
      if (next?.type === "op" && (next.value === "+" || next.value === "-")) {
        consume();
        tick();
        const right = parseTerm(depth);
        left = next.value === "+" ? left + right : left - right;
        if (!Number.isFinite(left)) throw new Error("Non-finite arithmetic result.");
      } else {
        break;
      }
    }
    return left;
  };

  const parseTerm = (depth: number): number => {
    let left = parseUnary(depth);
    while (true) {
      const next = peek();
      if (next?.type === "op" && (next.value === "*" || next.value === "/")) {
        consume();
        tick();
        const right = parseUnary(depth);
        if (next.value === "/") {
          if (right === 0) throw new Error("Division by zero.");
          left = left / right;
        } else {
          left = left * right;
        }
        if (!Number.isFinite(left)) throw new Error("Non-finite arithmetic result.");
      } else {
        break;
      }
    }
    return left;
  };

  const parseUnary = (depth: number): number => {
    if (depth > LIMITS.maxFormulaDepth) {
      throw new Error("Formula exceeds maximum nesting depth.");
    }
    const next = peek();
    if (next?.type === "op" && (next.value === "+" || next.value === "-")) {
      consume();
      tick();
      const val = parseUnary(depth + 1);
      return next.value === "-" ? -val : val;
    }
    return parsePrimary(depth);
  };

  const parsePrimary = (depth: number): number => {
    const token = consume();
    if (!token) throw new Error("Unexpected end of formula.");
    tick();

    if (token.type === "number") {
      return token.value;
    }

    if (token.type === "lparen") {
      const val = parseExpression(depth + 1);
      const close = consume();
      if (close?.type !== "rparen") {
        throw new Error("Missing closing parenthesis.");
      }
      return val;
    }

    if (token.type === "ident") {
      if (peek()?.type === "lparen") {
        if (!ALLOWED_FUNCTIONS.has(token.value)) {
          throw new Error(`Unknown function "${token.value}".`);
        }
        consume(); // lparen
        const args: number[] = [];
        if (peek()?.type !== "rparen") {
          while (true) {
            if (args.length >= LIMITS.maxFormulaArgs) {
              throw new Error(`Function "${token.value}" exceeds argument limit.`);
            }
            args.push(parseExpression(depth + 1));
            if (peek()?.type === "comma") {
              consume();
            } else {
              break;
            }
          }
        }
        const close = consume();
        if (close?.type !== "rparen") {
          throw new Error(`Missing closing parenthesis for "${token.value}".`);
        }
        return applyFunction(token.value, args);
      }

      if (!hasOwnKey(state, token.value)) {
        throw new Error(`Unknown state variable "${token.value}".`);
      }
      const raw = state[token.value];
      if (typeof raw !== "number" || !Number.isFinite(raw)) {
        throw new Error(`State variable "${token.value}" is not a finite number.`);
      }
      return raw;
    }

    throw new Error("Unexpected token in formula.");
  };

  try {
    const value = parseExpression(0);
    if (pos !== tokens.length) {
      return { ok: false, error: "Unexpected trailing tokens." };
    }
    if (!Number.isFinite(value)) {
      return { ok: false, error: "Formula result is not finite." };
    }
    return { ok: true, value };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Formula evaluation failed.",
    };
  }
}

function applyFunction(name: string, args: number[]): number {
  switch (name) {
    case "abs":
      if (args.length !== 1) throw new Error("abs() requires 1 argument.");
      return Math.abs(args[0]);
    case "floor":
      if (args.length !== 1) throw new Error("floor() requires 1 argument.");
      return Math.floor(args[0]);
    case "ceil":
      if (args.length !== 1) throw new Error("ceil() requires 1 argument.");
      return Math.ceil(args[0]);
    case "round": {
      if (args.length === 1) return Math.round(args[0]);
      if (args.length === 2) {
        const decimals = Math.trunc(args[1]);
        if (decimals < 0 || decimals > 6) {
          throw new Error("round() decimals must be between 0 and 6.");
        }
        const factor = 10 ** decimals;
        return Math.round(args[0] * factor) / factor;
      }
      throw new Error("round() requires 1 or 2 arguments.");
    }
    case "min":
      if (args.length < 1) throw new Error("min() requires at least 1 argument.");
      return Math.min(...args);
    case "max":
      if (args.length < 1) throw new Error("max() requires at least 1 argument.");
      return Math.max(...args);
    default:
      throw new Error(`Unknown function "${name}".`);
  }
}

export function computeDerivedValues(
  state: StateRecord,
  computed?: Record<string, string>,
): Record<string, number | string> {
  const results = createSafeDict<number | string>();
  if (!computed) return results;
  for (const key of Object.keys(computed)) {
    if (isForbiddenKey(key)) continue;
    const res = evaluateFormula(computed[key], state);
    results[key] = res.ok ? res.value : "—";
  }
  return results;
}

export function formatScalar(value: ScalarValue): string {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "—";
    if (Number.isInteger(value)) return String(value);
    return String(Number(value.toFixed(4)));
  }
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  return value;
}

export function interpolateTemplate(
  template: string,
  state: StateRecord,
  computed: Record<string, number | string>,
): string {
  return template.replace(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g, (_match, key: string) => {
    if (isForbiddenKey(key)) return "—";
    if (hasOwnKey(computed, key)) {
      const val = computed[key];
      return typeof val === "number" ? formatScalar(val) : val;
    }
    if (hasOwnKey(state, key)) {
      return formatScalar(state[key]);
    }
    return "—";
  });
}

export function resolveNumericValue(
  input: number | string,
  state: StateRecord,
  computed: Record<string, number | string>,
): number {
  if (typeof input === "number") {
    return Number.isFinite(input) ? input : 0;
  }
  const trimmed = input.trim();
  const match = /^\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}$/.exec(trimmed);
  if (match) {
    const key = match[1];
    if (hasOwnKey(computed, key) && typeof computed[key] === "number") {
      return computed[key] as number;
    }
    if (hasOwnKey(state, key) && typeof state[key] === "number") {
      return state[key] as number;
    }
    return 0;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : 0;
}

function countDecimals(n: number): number {
  const s = String(n);
  if (s.includes("e-") || s.includes("E-")) {
    const exp = Number(s.split(/[eE]-/)[1]);
    return Number.isFinite(exp) ? Math.min(6, exp) : 0;
  }
  const dot = s.indexOf(".");
  return dot === -1 ? 0 : Math.min(6, s.length - dot - 1);
}

/**
 * Computes the next finite stepper value, rounding to the shared precision of
 * min/max/step BEFORE clamping so the result is always strictly within [min, max].
 */
export function computeNextStepperValue(
  current: number,
  deltaSteps: number,
  min: number,
  max: number,
  step: number,
): number {
  const safeCurrent = Number.isFinite(current) ? current : min;
  const raw = safeCurrent + deltaSteps * step;
  if (!Number.isFinite(raw)) {
    return Math.min(max, Math.max(min, safeCurrent));
  }
  const decimals = Math.max(countDecimals(min), countDecimals(max), countDecimals(step));
  const rounded = Number(raw.toFixed(decimals));
  const finiteVal = Number.isFinite(rounded) ? rounded : raw;
  return Math.min(max, Math.max(min, finiteVal));
}
