"""TJ-031.25 R9 independent interface (E0433): the dedicated dayun
sub-function.

User decision 2026-12-06: the yearly page must locate its year
inside the dayun timeline without first visiting the bazi page, and
the yearly scenario itself still rejects traditional_role (G10
contract-bound scenarios) and carries no dayun. This sub-function is
the independent path: birth instant + explicitly selected role in,
exactly the already-adjudicated public dayun presentation out.

The real gate (``classical_dayun_timeline``) needs the sealed
knowledge snapshot, so -- exactly as test_tj0173 does locally -- the
success paths below stub the gate with a presentation built from
that file's synthetic composition (the established local stand-in
for the sealed composition chain). The stub is applied at the gate
only; the executor, the projection and the HTTP dispatch all run
for real. The contract rejections need no stub at all: they fail
before the gate is reached. Real end-to-end execution is pinned by
the sealed acceptance run.
"""

from __future__ import annotations

import copy
import importlib.util
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from tianji_kb.api import PUBLIC_SCENARIO_SUBFUNCTIONS, create_app
from tianji_kb.bazi_dayun_public import is_valid_public_dayun_presentation
from tianji_kb.public_projection import project_execution
from tianji_kb.scenario_engine import (
    execute_dayun_scenario,
    execute_scenario,
    registry as scenario_registry,
)

ROOT = Path(__file__).resolve().parents[1]


def _tj0173_fixture():
    """Load test_tj0173's synthetic-composition builder, once.

    Importing the test module by path (not by package name) keeps a
    single module instance and reuses its audited construction
    without duplicating ~150 lines of composition assembly here.
    """
    spec = importlib.util.spec_from_file_location(
        "_tj0173_dayun_presentation_fixture",
        ROOT / "tests" / "test_tj0173_dayun_public_presentation.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


_FIXTURE = _tj0173_fixture()
MALE_PRESENTATION = _FIXTURE._build(
    _FIXTURE.CASES["G1-Q1-forward-male-1958"])
FEMALE_PRESENTATION = _FIXTURE._build(
    _FIXTURE.CASES["G2-Q2-backward-female-1949"])

MALE_BIRTH = "1990-06-15T08:30:00+08:00"
FEMALE_BIRTH = "1992-03-20T14:00:00+08:00"


def _gate_stub_factory(presentation):
    def _stub(value, zone, traditional_role):
        return copy.deepcopy(presentation)
    return _stub


class DayunSubfunctionContractTests(unittest.TestCase):
    """Closed input contract: anything else fails before the gate."""

    def test_missing_role_rejected(self):
        with self.assertRaises(ValueError):
            execute_dayun_scenario({"birth_value": MALE_BIRTH})

    def test_missing_birth_rejected(self):
        with self.assertRaises(ValueError):
            execute_dayun_scenario({"traditional_role": "male"})

    def test_invalid_role_rejected(self):
        for role in ("other", "", None, 1, ["male"]):
            with self.subTest(role=role):
                with self.assertRaises(ValueError):
                    execute_dayun_scenario({
                        "birth_value": MALE_BIRTH,
                        "traditional_role": role})

    def test_extra_key_rejected(self):
        with self.assertRaises(ValueError):
            execute_dayun_scenario({
                "birth_value": MALE_BIRTH, "traditional_role": "male",
                "target_year": 2026})

    def test_non_string_birth_rejected(self):
        with self.assertRaises(ValueError):
            execute_dayun_scenario({
                "birth_value": 19900615, "traditional_role": "male"})

    def test_non_string_zone_rejected(self):
        with self.assertRaises(ValueError):
            execute_dayun_scenario({
                "birth_value": MALE_BIRTH, "traditional_role": "male",
                "birth_zone": 8})


class DayunSubfunctionExecutorTests(unittest.TestCase):
    """Executor: the gate's output, verbatim, in the dayun envelope."""

    def test_success_envelope(self):
        with patch("tianji_kb.scenario_engine._dayun_public_gate",
                   _gate_stub_factory(MALE_PRESENTATION)):
            raw = execute_dayun_scenario({
                "birth_value": MALE_BIRTH,
                "birth_zone": "Asia/Shanghai",
                "traditional_role": "male"})
        self.assertEqual(raw["scenario_id"], "dayun")
        self.assertEqual(raw["status"], "production_limited")
        self.assertEqual(
            raw["result"]["release_scope"], "dayun_presentation_only")
        self.assertTrue(is_valid_public_dayun_presentation(
            raw["result"]["dayun_presentation"]))
        self.assertEqual(raw["result"]["dayun_presentation"],
                         MALE_PRESENTATION)
        self.assertEqual(raw["rule_matches"], [])
        self.assertEqual(raw["evidence"], {})

    def test_gate_receives_exact_inputs(self):
        seen = {}

        def _recording_gate(value, zone, traditional_role):
            seen.update(value=value, zone=zone,
                        traditional_role=traditional_role)
            return copy.deepcopy(MALE_PRESENTATION)

        with patch("tianji_kb.scenario_engine._dayun_public_gate",
                   _recording_gate):
            execute_dayun_scenario({
                "birth_value": MALE_BIRTH,
                "traditional_role": "female"})
        self.assertEqual(seen, {
            "value": MALE_BIRTH, "zone": None,
            "traditional_role": "female"})

    def test_deterministic(self):
        with patch("tianji_kb.scenario_engine._dayun_public_gate",
                   _gate_stub_factory(MALE_PRESENTATION)):
            first = execute_dayun_scenario({
                "birth_value": MALE_BIRTH, "traditional_role": "male"})
            second = execute_dayun_scenario({
                "birth_value": MALE_BIRTH, "traditional_role": "male"})
        self.assertEqual(first, second)

    def test_role_selects_presentation(self):
        with patch("tianji_kb.scenario_engine._dayun_public_gate",
                   _gate_stub_factory(FEMALE_PRESENTATION)):
            raw = execute_dayun_scenario({
                "birth_value": FEMALE_BIRTH,
                "traditional_role": "female"})
        self.assertEqual(raw["result"]["dayun_presentation"]["role"],
                         {"traditional_role": "female",
                          "selection": "explicit_historical_category_"
                                       "not_inferred_identity"})
        self.assertEqual(
            raw["result"]["dayun_presentation"]["methods"]["sanming"]
            ["direction"]["value"], "backward")


class DayunSubfunctionProjectionTests(unittest.TestCase):
    """Projection: the dayun carrier is admitted; yearly still is not."""

    def _dayun_raw(self):
        return {
            "scenario_id": "dayun",
            "status": "production_limited",
            "public_release": False,
            "deterministic": True,
            "result": {
                "release_scope": "dayun_presentation_only",
                "dayun_presentation": copy.deepcopy(MALE_PRESENTATION),
            },
            "rule_matches": [],
            "trace": [{"step": "dayun_public_presentation"}],
            "evidence": {},
            "warnings": [],
            "limitations": [],
        }

    def test_projection_keeps_dayun_presentation(self):
        projected = project_execution(self._dayun_raw())
        self.assertEqual(projected["scenario_id"], "dayun")
        self.assertEqual(
            projected["result"]["dayun_presentation"], MALE_PRESENTATION)

    def test_projection_strips_forged_yearly_dayun(self):
        # No live execution: the yearly scenario needs the sealed
        # runtime locally (see _live() in test_tj0425). The strip
        # decision depends only on the envelope's scenario_id, so a
        # minimal yearly envelope carrying a forged (but valid)
        # dayun presentation proves the same point.
        raw = {
            "scenario_id": "yearly",
            "status": "production_limited",
            "public_release": False,
            "deterministic": True,
            "result": {
                "release_scope": "annual_structure_only",
                "dayun_presentation": copy.deepcopy(MALE_PRESENTATION),
            },
            "rule_matches": [],
            "trace": [{"step": "natal_bazi"}],
            "evidence": {},
            "warnings": [],
            "limitations": [],
        }
        projected = project_execution(raw)
        self.assertNotIn("dayun_presentation", projected["result"])
        self.assertEqual(projected["result"]["release_scope"],
                         "annual_structure_only")

    def test_yearly_still_rejects_traditional_role(self):
        with self.assertRaises(ValueError):
            execute_scenario("yearly", {
                "birth_value": MALE_BIRTH, "target_year": 2026,
                "traditional_role": "male"})


class DayunSubfunctionHttpTests(unittest.TestCase):
    """HTTP dispatch: admitted id, shared boundary, shared projection."""

    @classmethod
    def setUpClass(cls):
        cls.client = cls.enterClassContext(TestClient(create_app()))

    def test_http_success(self):
        with patch("tianji_kb.scenario_engine._dayun_public_gate",
                   _gate_stub_factory(MALE_PRESENTATION)):
            response = self.client.post("/api/v1/scenarios/public", json={
                "scenario_id": "dayun",
                "input": {"birth_value": MALE_BIRTH,
                          "birth_zone": "Asia/Shanghai",
                          "traditional_role": "male"}})
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["scenario_id"], "dayun")
        self.assertEqual(
            data["result"]["dayun_presentation"], MALE_PRESENTATION)

    def test_http_missing_role_is_422(self):
        response = self.client.post("/api/v1/scenarios/public", json={
            "scenario_id": "dayun",
            "input": {"birth_value": MALE_BIRTH}})
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["detail"]["code"],
                         "invalid_scenario_input")

    def test_http_unverified_period_is_422(self):
        with patch("tianji_kb.scenario_engine._dayun_public_gate",
                   _gate_stub_factory(MALE_PRESENTATION)):
            response = self.client.post("/api/v1/scenarios/public", json={
                "scenario_id": "dayun",
                "input": {"birth_value": "1920-06-15T08:30:00+08:00",
                          "birth_zone": "Asia/Shanghai",
                          "traditional_role": "male"}})
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["detail"]["code"],
                         "unverified_birth_period")

    def test_http_unknown_id_is_422(self):
        response = self.client.post("/api/v1/scenarios/public", json={
            "scenario_id": "dayun-timeline",
            "input": {"birth_value": MALE_BIRTH,
                      "traditional_role": "male"}})
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["detail"]["code"],
                         "unsupported_public_scenario")


class DayunSubfunctionAdmissionTests(unittest.TestCase):
    """Not a 12th scenario: no page, no registry entry."""

    def test_not_in_scenario_registry(self):
        rows = {item["id"]: item for item in scenario_registry()}
        self.assertEqual(len(rows), 11)
        self.assertNotIn("dayun", rows)

    def test_execute_scenario_rejects_dayun(self):
        with self.assertRaises(ValueError):
            execute_scenario("dayun", {
                "birth_value": MALE_BIRTH, "traditional_role": "male"})

    def test_admitted_in_subfunction_table(self):
        self.assertIs(PUBLIC_SCENARIO_SUBFUNCTIONS["dayun"],
                      execute_dayun_scenario)


if __name__ == "__main__":
    unittest.main()
