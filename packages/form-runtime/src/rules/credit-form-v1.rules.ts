import type { DomainRule, RuleContext, StateTransitionDraft } from "./types";

/**
 * Credit form domain rules V0.1 (frozen: D2 -> R001 / R002 / R005 only).
 * All rules are deterministic; declaration order is evaluation order (D5).
 */
export const CREDIT_FORM_RULES: readonly DomainRule[] = [
  {
    ruleId: "employment.unemployed.clear_fields",
    description:
      "R001: employmentStatus = unemployed -> CLEAR company / occupation / employmentStartDate",
    evaluate(context: RuleContext): readonly StateTransitionDraft[] {
      const status = context.state.employmentStatus;
      if (!status || status.value !== "unemployed") return [];
      const drafts: StateTransitionDraft[] = [];
      for (const fieldId of ["company", "occupation", "employmentStartDate"]) {
        const field = context.state[fieldId];
        if (field && field.value !== undefined) {
          drafts.push({ type: "CLEAR", fieldId });
        }
      }
      return drafts;
    },
  },
  {
    ruleId: "employment.income_conflict.clarify",
    description:
      "R002: annualIncome != monthlyIncome * 12 (both filled) -> CLARIFY annualIncome (D3)",
    evaluate(context: RuleContext): readonly StateTransitionDraft[] {
      const monthly = context.state.monthlyIncome?.value;
      const annual = context.state.annualIncome?.value;
      if (typeof monthly !== "number" || typeof annual !== "number") return [];
      if (annual === monthly * 12) return [];
      return [
        {
          type: "STATUS_CHANGE",
          fieldId: "annualIncome",
          status: "CLARIFY_REQUIRED",
          reasonCode: "CROSS_FIELD_INCOME_CONFLICT",
        },
      ];
    },
  },
  {
    ruleId: "education.degree.derive",
    description:
      "R006: education bachelor/master/doctor deterministically derives degree",
    evaluate(context: RuleContext): readonly StateTransitionDraft[] {
      const education = context.state.education?.value;
      if (typeof education !== "string") return [];
      if (education !== "bachelor" && education !== "master" && education !== "doctor") {
        return [];
      }
      if (context.state.degree?.value === education) return [];
      return [{ type: "SET", fieldId: "degree", value: education }];
    },
  },
  {
    ruleId: "contacts.incomplete.clarify",
    description:
      "R005: any contact item missing required properties -> CLARIFY contacts",
    evaluate(context: RuleContext): readonly StateTransitionDraft[] {
      const contacts = context.state.contacts?.value;
      if (!Array.isArray(contacts) || contacts.length === 0) return [];
      const itemSchema = context.schema.fields.contacts?.itemSchema;
      if (!itemSchema) return [];
      const hasIncomplete = contacts.some((item) => {
        if (typeof item !== "object" || item === null) return true;
        const record = item as Record<string, unknown>;
        return Object.entries(itemSchema).some(([key, type]) => {
          const value = record[key];
          if (value === undefined) return true;
          if (type === "string") return typeof value !== "string";
          if (type === "number") return typeof value !== "number";
          return false;
        });
      });
      if (!hasIncomplete) return [];
      return [
        {
          type: "STATUS_CHANGE",
          fieldId: "contacts",
          status: "CLARIFY_REQUIRED",
          reasonCode: "CONTACT_INCOMPLETE",
        },
      ];
    },
  },
];
