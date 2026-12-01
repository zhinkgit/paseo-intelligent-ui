import assert from "node:assert/strict";
import test from "node:test";
import {
  computeDerivedValues,
  computeNextStepperValue,
  createSafeDict,
  evaluateFormula,
  interpolateTemplate,
} from "../shared/expr.ts";

test("evaluateFormula handles arithmetic, precedence, unary operators, and functions", () => {
  const state = createSafeDict({ price: 12.5, qty: 4, discount: 20 });
  const r1 = evaluateFormula("round(price * qty * (1 - discount / 100), 2)", state);
  assert.deepEqual(r1, { ok: true, value: 40 });

  const r2 = evaluateFormula("max(abs(-5), min(10, 3 + 4))", state);
  assert.deepEqual(r2, { ok: true, value: 7 });
});

test("evaluateFormula rejects division by zero, unknown variables, forbidden keys, and deep nesting", () => {
  const state = createSafeDict({ a: 10, name: "hello" });

  assert.equal(evaluateFormula("a / 0", state).ok, false);
  assert.equal(evaluateFormula("missing + 1", state).ok, false);
  assert.equal(evaluateFormula("name + 1", state).ok, false);
  assert.equal(evaluateFormula("__proto__ + 1", state).ok, false);
  assert.equal(evaluateFormula("constructor + 1", state).ok, false);
  assert.equal(evaluateFormula("eval(1)", state).ok, false);
  assert.equal(evaluateFormula("((((((((((1))))))))))", state).ok, false);
});

test("computeDerivedValues does not allow computed-to-computed references", () => {
  const state = createSafeDict({ x: 5 });
  const derived = computeDerivedValues(state, {
    doubled: "x * 2",
    chained: "doubled + 1",
  });
  assert.equal(derived.doubled, 10);
  assert.equal(derived.chained, "—");
});

test("interpolateTemplate resolves computed then state safely", () => {
  const state = createSafeDict({ rpm: 40, flag: true });
  const computed = computeDerivedValues(state, { total: "rpm * 10" });
  assert.equal(
    interpolateTemplate("Total={{total}}, RPM={{rpm}}, Flag={{flag}}, Proto={{__proto__}}", state, computed),
    "Total=400, RPM=40, Flag=Yes, Proto=—",
  );
});

test("computeNextStepperValue keeps fractional and non-divisible step ranges strictly within [min, max]", () => {
  // Non-divisible step interval: min=0, max=0.6, step=1 must clamp to 0.6, never round up to 1
  assert.equal(computeNextStepperValue(0, 1, 0, 0.6, 1), 0.6);
  assert.equal(computeNextStepperValue(0.6, -1, 0, 0.6, 1), 0);
  // Fractional floating point precision
  assert.equal(computeNextStepperValue(0.1, 1, 0, 1, 0.2), 0.3);
  assert.equal(computeNextStepperValue(0.95, 1, 0, 1, 0.1), 1);
  assert.equal(computeNextStepperValue(0.05, -1, 0, 1, 0.1), 0);
});
