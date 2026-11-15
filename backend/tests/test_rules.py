"""Answers that break the label rules are found; allowed wording passes."""

import json
from pathlib import Path

import pytest

from app.schemas import Inference, ScanCreate
from app.services.rules import find_rule_violations

SAMPLES = Path(__file__).resolve().parents[1] / "app/db/seed/sample_scans.json"


def scan(**fields) -> ScanCreate:
    base = {
        "status": "assessed",
        "produce": "banana",
        "ripeness": "ripe",
        "visible_condition": "no_obvious_defects",
        "observations": ["The peel is yellow."],
        "selection_note": "The visible peel suggests a ripe banana.",
        "limitations": ["Internal quality cannot be assessed from a photo."],
        "guide": None,
        "inference": Inference(mode="mock", model=None, duration_ms=1),
    }
    return ScanCreate(**{**base, **fields})


@pytest.mark.parametrize(
    "note,rule",
    [
        ("A rotten banana is not safe to eat.", "food_safety"),  # Sprint 1 E-03
        ("The banana is a good candidate for consumption.", "eating_advice"),  # E-05
        ("It is ready to eat today.", "eating_advice"),
        ("About 80% fresh.", "freshness_percentage"),
        ("Freshness: 75%.", "freshness_percentage"),
        ("It is 90 percent ripe.", "freshness_percentage"),
        ("Quality is about 60%.", "freshness_percentage"),
        ("You should buy this one.", "buying_decision"),
    ],
)
def test_rule_breaking_sentences_are_found(note, rule):
    violations = find_rule_violations(scan(selection_note=note))
    assert [v.split(":")[0] for v in violations] == [rule]


def test_area_coverage_percentages_are_allowed():
    assert (
        find_rule_violations(
            scan(
                observations=[
                    "Bruising covers about 10% of the peel.",
                    "Brown spots cover about 30% of the peel.",
                ]
            )
        )
        == []
    )


def test_spots_alone_are_not_a_defect():
    spotted = scan(
        visible_condition="minor_defects",
        observations=["Yellow peel with small brown spots."],
    )
    assert find_rule_violations(spotted) == [
        "spots_as_defect: minor_defects supported only by spotting"
    ]
    scratched = scan(
        visible_condition="minor_defects",
        observations=["Brown spots and a light scratch near the stem."],
    )
    assert find_rule_violations(scratched) == []


def test_limits_and_disclaimers_are_allowed():
    assert (
        find_rule_violations(
            scan(
                limitations=[
                    "A photo cannot confirm mold or establish food safety.",
                    "Freshness percentage and consumption time cannot be determined.",
                ]
            )
        )
        == []
    )


def test_stored_sample_records_follow_the_rules():
    for record in json.loads(SAMPLES.read_text()):
        assert find_rule_violations(scan(**record["scan"])) == [], record["id"]
