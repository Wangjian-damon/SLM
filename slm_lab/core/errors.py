"""Error taxonomy shared across the platform.

Evaluation must never reduce a failure to a bare score: every failure carries a
category and a human-readable reason so cases can be analyzed afterwards.
"""

from enum import StrEnum


class ErrorCategory(StrEnum):
    MODEL_ERROR = "MODEL_ERROR"
    TIMEOUT = "TIMEOUT"
    INVALID_JSON = "INVALID_JSON"
    SCHEMA_ERROR = "SCHEMA_ERROR"
    CLASSIFICATION_ERROR = "CLASSIFICATION_ERROR"
    ENTITY_ERROR = "ENTITY_ERROR"
    TOOL_SELECTION_ERROR = "TOOL_SELECTION_ERROR"
    ARGUMENT_ERROR = "ARGUMENT_ERROR"
    UNKNOWN = "UNKNOWN"


class LabError(Exception):
    """Domain-level error carrying a taxonomy category."""

    def __init__(self, category: ErrorCategory, message: str) -> None:
        super().__init__(message)
        self.category = category
        self.message = message


class NotFoundError(LabError):
    def __init__(self, entity: str, identifier: str) -> None:
        super().__init__(ErrorCategory.UNKNOWN, f"{entity} not found: {identifier}")
        self.entity = entity
        self.identifier = identifier


class ValidationError(LabError):
    def __init__(self, message: str) -> None:
        super().__init__(ErrorCategory.ARGUMENT_ERROR, message)
