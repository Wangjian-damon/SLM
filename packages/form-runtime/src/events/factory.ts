import type { FormDomainEvent, FormEventType, EventCausedBy } from "./types";
import type { StateTransition } from "../runtime/types";
import type { FieldStatus } from "../state/types";

/** D6: deterministic sequence ids; no randomness inside the runtime. */
export interface IdAllocator {
  nextTransitionId(): string;
  nextEventId(): string;
}

export function createIdAllocator(): IdAllocator {
  let transition = 0;
  let event = 0;
  return {
    nextTransitionId: () => {
      transition += 1;
      return `t-${transition}`;
    },
    nextEventId: () => {
      event += 1;
      return `evt-${event}`;
    },
  };
}

export function statusEventType(status: FieldStatus | undefined): FormEventType {
  switch (status) {
    case "CONFIRM_REQUIRED":
      return "FIELD_CONFIRMATION_REQUIRED";
    case "CLARIFY_REQUIRED":
      return "FIELD_CLARIFICATION_REQUIRED";
    case "RESOLVING":
      return "FIELD_RESOLUTION_REQUESTED";
    default:
      return "FIELD_UPDATED";
  }
}

/** D7: direct value changes -> FIELD_UPDATED; derived transitions map by type/status. */
export function eventTypeForTransition(transition: StateTransition): FormEventType {
  if (transition.type === "CLEAR") return "FIELD_CLEARED";
  if (transition.type === "STATUS_CHANGE") {
    return statusEventType(transition.status);
  }
  return "FIELD_UPDATED";
}

export function eventForTransition(
  alloc: IdAllocator,
  transition: StateTransition,
): FormDomainEvent {
  const causedBy: EventCausedBy =
    transition.origin === "DIRECT"
      ? { actionId: transition.causedByActionId, transitionId: transition.transitionId }
      : { ruleId: transition.ruleId, transitionId: transition.transitionId };
  return {
    eventId: alloc.nextEventId(),
    type: eventTypeForTransition(transition),
    fieldId: transition.fieldId,
    reasonCode: transition.reasonCode,
    causedBy,
  };
}

export function rejectionEvent(
  alloc: IdAllocator,
  actionId: string,
  fieldId: string | undefined,
  reasonCode: string | undefined,
): FormDomainEvent {
  return {
    eventId: alloc.nextEventId(),
    type: "ACTION_REJECTED",
    fieldId,
    reasonCode,
    causedBy: { actionId },
  };
}
