import pytest

from baton.engine import run_case
from baton.stress import ALL


@pytest.mark.parametrize("make", ALL, ids=lambda f: f.__name__.upper())
def test_stress(make):
    case, exp = make()
    rep = run_case(case)
    for rid, status in exp.get("rules", {}).items():
        assert rep.rules[rid].status == status, (rid, rep.rules[rid].trace)
    for did, want in exp.get("dims", {}).items():
        d = rep.dimensions[did]
        if want == "indeterminate":
            assert d.indeterminate
        else:
            assert d.label == want
    for iid, checks in exp.get("inds", {}).items():
        checks = checks if isinstance(checks, list) else [checks]
        for attr, val in checks:
            assert getattr(rep.indicators[iid], attr) == val, (iid, attr, rep.indicators[iid])
