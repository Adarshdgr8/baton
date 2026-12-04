import csv

from baton import cli
from baton.reliability import cohen_kappa


def test_kappa_values():
    assert cohen_kappa([(1, 1), (2, 2), (3, 3)]) == 1.0
    assert cohen_kappa([]) is None
    assert cohen_kappa([(1, 1), (1, 1)]) == 1.0          # no expected disagreement
    k = cohen_kappa([(1, 1), (1, 2), (2, 2), (2, 1)])
    assert k == 0.0
    assert cohen_kappa([(1, 2), (2, 3)], weighted=True) < 1


def _write(path, rows):
    with open(path, "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["case_id", "indicator", "value"])
        w.writerows(rows)


def test_compare_and_cli(tmp_path):
    a, b = tmp_path / "a.csv", tmp_path / "b.csv"
    _write(a, [("c1", "S2", "0.72"), ("c2", "S2", "0.30"), ("c1", "S1", "3"), ("c2", "S1", ""), ("c1", "ZZ", "1")])
    _write(b, [("c1", "S2", "0.74"), ("c2", "S2", "0.45"), ("c1", "S1", "3"), ("c2", "S1", "4")])
    assert cli.main(["kappa", str(a), str(b), "--out", str(tmp_path / "k.json")]) == 0
    from baton.reliability import compare
    r = compare(a, b)
    assert r["indicators"]["S2"]["agreement"] == 0.5
    assert r["indicators"]["S1"]["one_coder_missing"] == 1
    assert cli.main(["sheet", "--cases", "c1,c2", "--out", str(tmp_path / "s.csv")]) == 0
    assert len((tmp_path / "s.csv").read_text().splitlines()) == 43
