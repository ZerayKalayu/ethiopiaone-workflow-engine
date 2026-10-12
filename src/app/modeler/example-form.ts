/**
 * Ready-to-run example definition for the "Open Form Example" action.
 *
 * The passport intake form the BPMN example's reception user task binds by key
 * (`<ethio:formDefinition formKey="PASSPORT_INTAKE"/>` in `example-bpmn.ts`), so
 * opening this form, the BPMN example and the DMN example gives one coherent,
 * deployable scenario: the form collects `applicationType`, `reason` and
 * `processingOption` (the three inputs of the `Decision_ServiceFee` table) plus
 * `docValid`, which the BPMN gateway routes on, and `fullName`, which the reject
 * email greets.
 *
 * The document is a form-js editor schema (`type: "default"`, a `components`
 * tree), not the JSON Schema the backend persists - a form authored in the
 * modeler holds the editor document, and `form-schema-codec` converts on the way
 * out. Component types are form-js 2.x names (`textfield`, `select`, `checkbox`);
 * a wrong name is refused by the editor at import time.
 *
 * The `select` values are exactly the strings the DMN decision table matches
 * (`"NEW PASSPORT"`, `"2 DAYS"`, ...), so a form filled in and a decision
 * evaluated speak the same language. They carry a human `label` because the
 * engine matches the `value`, not what the applicant reads.
 */

import type { FormJsSchema } from "../models/form.model";

/** The form's display name (mirrors the backend's `form_definition.title`). */
export const FORM_EXAMPLE_NAME = "Passport Intake Form";

/**
 * The stable key the BPMN example's user task names. It is set explicitly rather
 * than derived from the name: `slugify` turns separators into hyphens, so a name
 * can never yield the underscore form `PASSPORT_INTAKE` the diagram expects.
 */
export const FORM_EXAMPLE_KEY = "PASSPORT_INTAKE";

export function buildFormExampleSchema(): FormJsSchema {
  return {
    type: "default",
    keyed: true,
    components: [
      {
        id: "ExampleHeading",
        type: "text",
        text: "# Passport intake\n\nReception captures the application here. **Application type**, **Reason** and **Processing option** feed the passport service-fee decision; **Supporting documents valid** drives the review/reject gateway.",
      },
      {
        id: "fullName",
        key: "fullName",
        type: "textfield",
        label: "Full name",
        validate: { required: true },
      },
      {
        id: "applicationType",
        key: "applicationType",
        type: "select",
        label: "Application type",
        valuesSource: "static",
        values: [
          { label: "New passport", value: "NEW PASSPORT" },
          { label: "Renewal", value: "RENEWAL" },
          { label: "Lost passport", value: "LOST PASSPORT" },
        ],
        validate: { required: true },
      },
      {
        id: "reason",
        key: "reason",
        type: "select",
        label: "Reason",
        valuesSource: "static",
        values: [
          { label: "Not applicable", value: "-" },
          { label: "Expired", value: "EXPIRED" },
          { label: "Page runout", value: "PAGE_RUNOUT" },
          { label: "Expired with correction", value: "EXPIRED_WITH_CORRECTION" },
          { label: "Valid but damaged", value: "VALID_AND_DAMAGED" },
          { label: "Damaged with correction", value: "DAMAGED_WITH_CORRECTION" },
          { label: "Lost", value: "LOST" },
          { label: "Lost with correction", value: "LOST_WITH_CORRECTION" },
        ],
        validate: { required: true },
      },
      {
        id: "processingOption",
        key: "processingOption",
        type: "select",
        label: "Processing option",
        valuesSource: "static",
        values: [
          { label: "Normal", value: "NORMAL" },
          { label: "2 days", value: "2 DAYS" },
          { label: "5 days", value: "5 DAYS" },
        ],
        validate: { required: true },
      },
      {
        id: "docValid",
        key: "docValid",
        type: "checkbox",
        label: "Supporting documents valid",
      },
    ],
  };
}
