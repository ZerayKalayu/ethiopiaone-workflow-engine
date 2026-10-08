/**
 * TypeScript port of the integration service's ConditionEvaluator (FEEL-lite)
 * so the in-browser simulation evaluates exclusive-gateway conditions with
 * exactly the same semantics as the custom engine.
 *
 * Supported surface: an optional `=` prefix, unary comparisons
 * (`>`, `>=`, `<`, `<=`, `=`, `!=`), boolean literals, double-quoted strings,
 * numbers and variable references, combined with lowercase `and` / `or`.
 * Unknown variables evaluate to null -> comparisons against null are false
 * (except `!=` which is true), mirroring the engine to avoid false routing.
 */

export type SimValue = boolean | number | string;

const PREFIX = /^\s*=\s*/;
const TERM = /^\s*([\w][\w-]*)\s*(>=|<=|!=|=|>|<)?\s*(.*?)\s*$/;

export function evaluateCondition(
  expression: string | null | undefined,
  variables: Record<string, SimValue>,
): boolean {
  if (expression == null || String(expression).trim() === "") return true;
  const raw = String(expression).replace(PREFIX, "").trim();
  return evalOr(raw, variables);
}

function evalOr(expr: string, variables: Record<string, SimValue>): boolean {
  for (const part of expr.split(/\s+or\s+/)) {
    if (evalAnd(part, variables)) return true;
  }
  return false;
}

function evalAnd(expr: string, variables: Record<string, SimValue>): boolean {
  for (const part of expr.split(/\s+and\s+/)) {
    if (!evalTerm(part, variables)) return false;
  }
  return true;
}

function evalTerm(term: string, variables: Record<string, SimValue>): boolean {
  const m = TERM.exec(term.trim());
  if (!m) return false;
  const [, name, op, rightRaw] = m;
  const opKey = op ?? "";

  if (opKey === "") {
    // Bare name -> true only when the variable is boolean true.
    return variables[name] === true;
  }

  const right = resolveOperand(rightRaw.trim(), variables);
  const left = resolveVariable(name, variables);

  if (
    left === null ||
    left === undefined ||
    right === null ||
    right === undefined
  ) {
    return opKey === "!=";
  }
  return compare(left, right, opKey);
}

function resolveOperand(
  raw: string,
  variables: Record<string, SimValue>,
): SimValue | null {
  if (raw === "") return null;
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (/^["'].*["']$/.test(raw)) return raw.slice(1, -1);
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  return resolveVariable(raw, variables);
}

function resolveVariable(
  name: string,
  variables: Record<string, SimValue>,
): SimValue | null {
  if (name === "true") return true;
  if (name === "false") return false;
  if (Object.prototype.hasOwnProperty.call(variables, name)) {
    const v = variables[name];
    if (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim())) {
      return Number(v);
    }
    return v;
  }
  return null;
}

function compare(
  left: SimValue,
  right: SimValue,
  op: string,
): boolean {
  // Numeric comparison wins when either side is a number.
  const ln = toNumber(left);
  const rn = toNumber(right);
  const numeric = ln !== null && rn !== null;
  const a = numeric ? (ln as number) : left;
  const b = numeric ? (rn as number) : right;

  switch (op) {
    case ">":
      return a > b;
    case ">=":
      return a >= b;
    case "<":
      return a < b;
    case "<=":
      return a <= b;
    case "=":
      return a === b;
    case "!=":
      return a !== b;
    default:
      return false;
  }
}

function toNumber(v: SimValue): number | null {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))) {
    return Number(v);
  }
  return null;
}