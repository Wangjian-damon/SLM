export type FormEventType =
  | "FIELD_UPDATED"
  | "FIELD_CLEARED"
  | "FIELD_CONFIRMATION_REQUIRED"
  | "FIELD_CLARIFICATION_REQUIRED"
  | "FIELD_RESOLUTION_REQUESTED"
  | "ACTION_REJECTED"
  | "RULE_APPLIED";

export interface EventCausedBy {
  readonly actionId?: string;
  readonly transitionId?: string;
  readonly ruleId?: string;
}

export interface FormDomainEvent {
  readonly eventId: string;
  readonly type: FormEventType;
  readonly fieldId?: string;
  readonly reasonCode?: string;
  readonly causedBy: EventCausedBy;
}
