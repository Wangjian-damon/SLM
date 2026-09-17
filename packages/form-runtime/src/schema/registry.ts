import type { DomainRule } from "../rules/types";
import type { FormSchema } from "./types";
import { parseFieldPath } from "../state/selectors";

/**
 * Read-only view over a frozen FormSchema. Rules may be attached so a form
 * ships as one artifact (schema + its domain rules).
 */
export class SchemaRegistry {
  private readonly fields: Map<string, FormSchema["fields"][string]>;
  private readonly ruleSet: readonly DomainRule[];

  constructor(
    private readonly schema: FormSchema,
    rules: readonly DomainRule[] = [],
  ) {
    this.fields = new Map(Object.entries(schema.fields));
    this.ruleSet = rules;
  }

  hasField(path: string): boolean {
    const parsed = parseFieldPath(path);
    if (!parsed) return false;
    const field = this.fields.get(parsed.fieldId);
    if (!field) return false;
    if (parsed.segments.length === 0) return true;
    // Nested segments are only meaningful on array fields whose item schema
    // declares every dotted key.
    if (field.type !== "array") return false;
    return parsed.segments.every((segment) => {
      if (segment.kind === "key") {
        return field.itemSchema ? segment.key in field.itemSchema : false;
      }
      return true;
    });
  }

  getField(fieldId: string): FormSchema["fields"][string] | undefined {
    return this.fields.get(fieldId);
  }

  /** Top-level field ids in declaration order. */
  listFieldIds(): string[] {
    return [...this.fields.keys()];
  }

  getRules(): readonly DomainRule[] {
    return this.ruleSet;
  }

  getSchema(): FormSchema {
    return this.schema;
  }
}
