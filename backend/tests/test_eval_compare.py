"""Değerlendirme karşılaştırıcısı: doğru ama farklı yazılmış sonuçları kabul etmeli, yanlışları reddetmeli."""

import datetime as dt
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from eval_llm import compare  # noqa: E402

REF = [("Giyim", 0.1372), ("Kitap", 0.0473), ("Spor", 0.0613)]


def test_column_names_order_and_percent_scale_do_not_matter():
    got = [(13.72, "Giyim", 1200), (6.13, "Spor", 900), (4.73, "Kitap", 800)]
    assert compare(REF, got)[0]


def test_rows_must_pair_correctly():
    swapped = [("Giyim", 0.0473), ("Kitap", 0.1372), ("Spor", 0.0613)]
    assert not compare(REF, swapped)[0]


def test_row_count_and_wrong_values_fail():
    assert not compare(REF, REF[:2])[0]
    assert not compare([(31,)], [(1594,)])[0]


def test_month_formats_are_equivalent():
    ref = [(dt.datetime(2025, 1, 1), 10.0), (dt.datetime(2025, 2, 1), 12.0)]
    assert compare(ref, [("2025-02", 12), ("2025-01", 10)])[0]
    assert compare(ref, [(dt.date(2025, 1, 1), 10.004), (dt.date(2025, 2, 1), 12.0)])[0]


def test_first_row_mode_ignores_rest():
    ref = [("Maaş", 100.0), ("Kira", 50.0)]
    assert compare(ref, [("Maaş", 100.0)], mode="first_row")[0]
    assert not compare(ref, [("Kira", 50.0)], mode="first_row")[0]
