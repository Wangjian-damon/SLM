"""Tool routing evaluator — reserved, not registered yet.

Planned contract: score selected tools against expected candidate_tools
(TOOL_SELECTION_ERROR / ARGUMENT_ERROR for bad arguments). Implement and
register in slm_lab/evaluators/__init__.py when the milestone needs it.
"""


class ToolRoutingEvaluator:
    evaluator_id = "tool_routing"

    def __init__(self, *_: object, **__: object) -> None:
        raise NotImplementedError(
            "ToolRoutingEvaluator is reserved for a future milestone"
        )
