"""Tests for the temperature-softmax shared by provider and fitting script."""

import pytest
from slm_lab.adapters.mlx.provider import option_distribution
from slm_lab.core.errors import LabError

_LOGPROBS = {"a": -0.1, "b": -2.3, "c": -4.0}


def test_default_is_raw_softmax() -> None:
    raw = option_distribution(_LOGPROBS)
    tempered = option_distribution(_LOGPROBS, temperature=1.0)
    assert raw.keys() == tempered.keys()
    for option in raw:
        assert raw[option] == pytest.approx(tempered[option])
    assert sum(raw.values()) == pytest.approx(1.0)


def test_argmax_invariant_under_temperature() -> None:
    def argmax(temp: float) -> str:
        dist = option_distribution(_LOGPROBS, temp)
        return max(dist, key=dist.get)  # type: ignore[arg-type,return-value]

    assert argmax(0.1) == "a"
    assert argmax(10.0) == "a"


def test_low_temperature_sharpens_high_flattens() -> None:
    sharp = option_distribution(_LOGPROBS, 0.1)
    flat = option_distribution(_LOGPROBS, 10.0)
    assert sharp["a"] > option_distribution(_LOGPROBS)["a"] > flat["a"]
    assert flat["b"] > option_distribution(_LOGPROBS)["b"] > sharp["b"]
    assert sum(sharp.values()) == pytest.approx(1.0)
    assert sum(flat.values()) == pytest.approx(1.0)


def test_invalid_temperature_rejected() -> None:
    with pytest.raises(LabError):
        option_distribution(_LOGPROBS, temperature=0.0)
    with pytest.raises(LabError):
        option_distribution(_LOGPROBS, temperature=-1.0)
