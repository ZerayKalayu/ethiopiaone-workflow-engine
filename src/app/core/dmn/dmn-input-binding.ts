
/**
 * Pure helpers for linking a DMN input column to a form field from the
 * DmnVariableCatalog. No Angular, no dmn-js: operates on plain clause objects
 * so it can be unit tested under Node.
 */

import { DmnVariableCatalogEntry } from "./dmn-variable-catalog";
import { feelStringLiteralList } from "./dmn-variable-catalog";

export interface DmnInputClause {
  label?: string;
  typeRef?: string;
  inputExpression?: { text?: string; typeRef?: string } | string;
  inputValues?: { text?: string } | string;
  [key: string]: unknown;
}

/** Read the expression text from a clause, supporting both object and string. */
export function inputExpressionText(clause: DmnInputClause | null | undefined): string {
  if (!clause) return "";
  const ie = clause.inputExpression;
  if (ie == null) return "";
  if (typeof ie === "string") return ie;
  return String(ie.text ?? "");
}

export function inputValuesText(clause: DmnInputClause | null | undefined): string {
  if (!clause) return "";
  const iv = clause.inputValues;
  if (iv == null) return "";
  if (typeof iv === "string") return iv;
  return String(iv.text ?? "");
}

export function isLinkedToField(
  clause: DmnInputClause | null | undefined,
  catalog: DmnVariableCatalogEntry[]
): DmnVariableCatalogEntry | undefined {
  const expr = inputExpressionText(clause).trim();
  if (!expr) return undefined;
  return catalog.find((e) => e.name === expr);
}

export interface ApplyResult {
  applied: boolean;
  expression: string;
  typeRef: string;
  inputValues: string;
  label: string;
}

/**
 * Apply a catalog entry to an input clause, mutating it and returning a summary.
 * Writes: inputExpression.text (variable name), label (field label, unless
 * already user-edited? here always set default), typeRef, inputValues.text
 * (FEEL string literal list from allowedValues when present).
 */
export function applyFieldToInputClause(
  clause: DmnInputClause,
  entry: DmnVariableCatalogEntry,
  options: { overwriteLabel?: boolean; syncValues?: boolean; lastAutoLabel?: string } = {}
): ApplyResult {
  const overwriteLabel = options.overwriteLabel !== false;
  const syncValues = options.syncValues !== false;

  const expression = entry.name;
  const typeRef = entry.dmnType === "date and time" ? "date and time" : entry.dmnType;

  if (typeof clause.inputExpression === "string" || clause.inputExpression == null) {
    clause.inputExpression = { text: expression, typeRef };
  } else {
    clause.inputExpression.text = expression;
    clause.inputExpression.typeRef = typeRef;
  }
  // typeRef is written only on inputExpression, not on the input clause.
  // (clause.typeRef legacy cleanup handled separately)

  const lastAutoLabel = options.lastAutoLabel;
  const userEdited = lastAutoLabel !== undefined && String(clause.label ?? "").trim() !== "" && String(clause.label ?? "") !== lastAutoLabel;
  if (!clause.label || (overwriteLabel && !userEdited)) clause.label = entry.label;

  let inputValues = inputValuesText(clause);
  if (syncValues && entry.allowedValues && entry.allowedValues.length > 0) {
    inputValues = feelStringLiteralList(entry.allowedValues);
    if (typeof clause.inputValues === "string" || clause.inputValues == null) {
      clause.inputValues = { text: inputValues };
    } else {
      clause.inputValues.text = inputValues;
    }
  }

  return { applied: true, expression, typeRef, inputValues, label: String(clause.label ?? "") };
}

/** Mark a clause as "not linked" by clearing only the catalog-derived metadata? No-op helper. */
export function clearInputClauseLink(clause: DmnInputClause): void {
  if (clause.inputValues && typeof clause.inputValues !== "string") {
    // leave inputValues; only expression cleared
  }
  if (typeof clause.inputExpression === "string") {
    clause.inputExpression = "";
  } else if (clause.inputExpression) {
    clause.inputExpression.text = "";
  }
}

export function syncInputValues(clause: DmnInputClause, entry: DmnVariableCatalogEntry): string {
  const list = feelStringLiteralList(entry.allowedValues);
  if (typeof clause.inputValues === "string" || clause.inputValues == null) {
    clause.inputValues = { text: list };
  } else {
    clause.inputValues.text = list;
  }
  return list;
}
export function normalizeInputClauseTypeRef(clause: any): void {
  if (!clause) return;
  const ie = clause.inputExpression;
  const inputTypeRef = clause.typeRef;
  let exprTypeRef: string | undefined;
  if (ie && typeof ie !== "string") exprTypeRef = ie.typeRef;
  if (inputTypeRef && !exprTypeRef) {
    if (ie && typeof ie !== "string") ie.typeRef = inputTypeRef;
  }
  if (inputTypeRef) {
    delete clause.typeRef;
  }
}
