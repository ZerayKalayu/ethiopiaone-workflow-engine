import type { FormJsSchema } from "../models/form.model";
import { fromJsonSchema, toJsonSchema } from "./form-schema-codec";

const selectComponent = (key: string, values: unknown[]) => ({
  id: key,
  key,
  type: "select",
  label: key,
  valuesSource: "static",
  values,
});

describe("form-schema-codec", () => {
  describe("toJsonSchema", () => {
    it("writes enum from values without requiring valuesSource:static", () => {
      const schema = toJsonSchema({
        type: "default",
        keyed: true,
        components: [selectComponent("applicationType", ["NEW PASSPORT", "RENEWAL"])],
      } as unknown as FormJsSchema);

      const prop = schema.properties!["applicationType"];
      expect(prop["enum"]).toEqual(["NEW PASSPORT", "RENEWAL"]);
      expect(prop["x-form-js-type"]).toBe("select");
    });

    it("persists labels alongside enum values via x-form-js-enum-labels", () => {
      const schema = toJsonSchema({
        type: "default",
        keyed: true,
        components: [
          {
            id: "reason",
            key: "reason",
            type: "select",
            label: "Reason",
            valuesSource: "static",
            values: [
              { value: "NEW", label: "New Passport" },
              { value: "RENEW", label: "Renewal" },
            ],
          },
        ],
      } as unknown as FormJsSchema);

      const prop = schema.properties!["reason"];
      expect(prop["enum"]).toEqual(["NEW", "RENEW"]);
      expect(prop["x-form-js-enum-labels"]).toEqual(["New Passport", "Renewal"]);
    });

    it("writes plain values when entries have no labels", () => {
      const schema = toJsonSchema({
        type: "default",
        keyed: true,
        components: [selectComponent("tier", ["a", "b"])],
      } as unknown as FormJsSchema);

      const prop = schema.properties!["tier"];
      expect(prop["enum"]).toEqual(["a", "b"]);
      expect(prop["x-form-js-enum-labels"]).toBeUndefined();
    });

    it("omits enum for a select with no values", () => {
      const schema = toJsonSchema({
        type: "default",
        keyed: true,
        components: [selectComponent("empty", [])],
      } as unknown as FormJsSchema);

      const prop = schema.properties!["empty"];
      expect(prop["enum"]).toBeUndefined();
      expect(prop["x-form-js-enum-labels"]).toBeUndefined();
    });

    it("treats only the default placeholder as having no options", () => {
      const schema = toJsonSchema({
        type: "default",
        keyed: true,
        components: [{
          id: "bad",
          key: "bad",
          type: "select",
          label: "Bad",
          valuesSource: "static",
          values: [{ value: "value", label: "Value" }],
        }],
      } as unknown as FormJsSchema);

      expect(schema.properties!["bad"]["enum"]).toBeUndefined();
    });

    it("keeps real single-value options", () => {
      const schema = toJsonSchema({
        type: "default",
        keyed: true,
        components: [{
          id: "single",
          key: "single",
          type: "select",
          label: "Single",
          valuesSource: "static",
          values: [{ value: "only", label: "Only option" }],
        }],
      } as unknown as FormJsSchema);

      expect(schema.properties!["single"]["enum"]).toEqual(["only"]);
    });
  });

  describe("fromJsonSchema", () => {
    it("reads enum values back as select values with label === value", () => {
      const schema = fromJsonSchema({
        type: "object",
        properties: {
          tier: { type: "string", enum: ["a", "b"], "x-form-js-type": "select" },
        },
      });

      const components = (schema as { components: unknown[] }).components;
      expect(components[0]["values"]).toEqual([
        { value: "a", label: "a" },
        { value: "b", label: "b" },
      ]);
    });

    it("restores stored labels from x-form-js-enum-labels", () => {
      const schema = fromJsonSchema({
        type: "object",
        properties: {
          reason: {
            type: "string",
            enum: ["NEW", "RENEW"],
            "x-form-js-type": "select",
            "x-form-js-enum-labels": ["New Passport", "Renewal"],
          },
        },
      });

      const components = (schema as { components: unknown[] }).components;
      expect(components[0]["values"]).toEqual([
        { value: "NEW", label: "New Passport" },
        { value: "RENEW", label: "Renewal" },
      ]);
    });

    it("falls back to value as label when labels list is shorter than enum", () => {
      const schema = fromJsonSchema({
        type: "object",
        properties: {
          tier: {
            type: "string",
            enum: ["a", "b", "c"],
            "x-form-js-type": "select",
            "x-form-js-enum-labels": ["Option A"],
          },
        },
      });

      const components = (schema as { components: unknown[] }).components;
      expect(components[0]["values"]).toEqual([
        { value: "a", label: "Option A" },
        { value: "b", label: "b" },
        { value: "c", label: "c" },
      ]);
    });
  });

  describe("round trip", () => {
    it("preserves values and labels through toJsonSchema then fromJsonSchema", () => {
      const editorDoc = {
        type: "default",
        keyed: true,
        components: [
          {
            id: "applicationType",
            key: "applicationType",
            type: "select",
            label: "Application Type",
            valuesSource: "static",
            values: [
              { value: "NEW", label: "New Passport" },
              { value: "RENEW", label: "Renewal" },
            ],
          },
        ],
      };

      const jsonSchema = toJsonSchema(editorDoc as unknown as FormJsSchema);
      const back = fromJsonSchema(jsonSchema);

      const components = (back as { components: unknown[] }).components;
      expect(components[0]["type"]).toBe("select");
      expect(components[0]["values"]).toEqual([
        { value: "NEW", label: "New Passport" },
        { value: "RENEW", label: "Renewal" },
      ]);
    });
  });
});
