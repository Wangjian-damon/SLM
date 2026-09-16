"""Entity extraction evaluator — reserved, not registered yet.

Planned contract: compare entity sets/annotations between expected and parsed
output; failure category ENTITY_ERROR. Implement and register in
slm_lab/evaluators/__init__.py when the milestone needs it.
"""


class EntityEvaluator:
    evaluator_id = "entity"

    def __init__(self, *_: object, **__: object) -> None:
        raise NotImplementedError(
            "EntityEvaluator is reserved for a future milestone"
        )
