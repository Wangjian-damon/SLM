"""Unit tests for the MLX provider pure helpers."""

from slm_lab.adapters.mlx.provider import _common_prefix_len


def test_common_prefix_len_identical() -> None:
    assert _common_prefix_len([1, 2, 3], [1, 2, 3]) == 3


def test_common_prefix_len_partial() -> None:
    assert _common_prefix_len([1, 2, 3, 4], [1, 2, 9]) == 2


def test_common_prefix_len_no_overlap() -> None:
    assert _common_prefix_len([1, 2], [3, 4]) == 0


def test_common_prefix_len_empty() -> None:
    assert _common_prefix_len([], [1, 2]) == 0
    assert _common_prefix_len([1], []) == 0
