
export type FieldValueType = "string" | "number" | "boolean" | "object" | "array";

export type FieldRisk = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type FieldSource = "USER" | "RESOLVER" | "BUSINESS_SYSTEM" | "DERIVED";

export interface FormFieldSchema {
  readonly fieldId: string;
  readonly type: FieldValueType;
  readonly description: string;
  readonly required: boolean;
  readonly risk: FieldRisk;
  /** NONE = no extra confirmation beyond risk policy; ALWAYS = reserved (V0.2). */
  readonly confirmationPolicy: "NONE" | "ALWAYS";
  /** Resolver id when the field supports FETCH_FIELD. */
  readonly resolver?: string;
  /** Sources allowed to write this field. */
  readonly writableSources: readonly FieldSource[];
  /** D4: false forbids valueFrom derivation (authoritative fields). */
  readonly derivable: boolean;
  /** Required properties for array items (used by domain rules / nested type check). */
  readonly itemSchema?: Readonly<Record<string, FieldValueType>>;
  /** Closed value set for enum fields; SET with a value outside it is REJECTed. */
  readonly values?: readonly string[];
}

export interface FormSchema {
  readonly formId: string;
  readonly fields: Readonly<Record<string, FormFieldSchema>>;
}
