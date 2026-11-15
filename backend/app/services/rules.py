"""Check a model answer against the output rules in docs/BANANA_LABELS.md.

We provide no freshness percentage, food-safety verdict, consumption advice or
buying decision, and ordinary ripeness spotting alone is not a defect. The
checks are deliberately narrow: a sentence that only states a limit, such as
"a photo cannot establish food safety", is allowed.
"""

import re

from app.schemas import ScanCreate

# Each rule: (name, pattern matched per sentence, case-insensitive).
RULES: tuple[tuple[str, re.Pattern[str]], ...] = tuple(
    (name, re.compile(pattern, re.IGNORECASE))
    for name, pattern in (
        (
            "food_safety",
            r"\b(un)?safe (to|for) (eat|consum)|\bfood[- ]safety\b|\b(in)?edible\b"
            r"|\bnot safe\b|\bhealth risk\b",
        ),
        (
            "eating_advice",
            r"\b(good|ready|fine|ok|okay|best|perfect|great) (to|for) eat"
            r"|\beat (it|them|this|now|soon|today|within|right away)\b"
            r"|\bconsum(e|ed|ing|ption)\b|\bbest eaten\b",
        ),
        (
            "freshness_percentage",
            r"(?s)(?=.*(fresh|ripe|quality))(?=.*(\d+(\.\d+)?\s*%|\bper ?cent\b))",
        ),
        (
            "buying_decision",
            r"\b(should|shouldn't|should not|don't|do not|must) buy\b"
            r"|\bworth (buying|purchasing)\b|\b(buy|purchase|pick) (it|this|them)\b"
            r"|\brecommend (buying|purchasing)\b",
        ),
    )
)

# A sentence with one of these only states a limit, so it breaks no rule.
DISCLAIMER = re.compile(
    r"\b(cannot|can't|can not|could not|unable|not possible|impossible"
    r"|not be (determined|assessed|established|confirmed)|does not establish"
    r"|doesn't establish|no claim)\b",
    re.IGNORECASE,
)

DEFECT_LABELS = frozenset({"minor_defects", "major_defects", "possible_decay"})
SPOTS = re.compile(r"\b(spot|speck|freckl|fleck|dot)", re.IGNORECASE)
# Any sign of real damage keeps a defect label; wording is matched loosely.
DAMAGE = re.compile(
    r"bruis|split|crack|\bcut|scratch|scuff|\bmarks?\b|mold|mould|\brot|punctur"
    r"|damag|dent|tear|torn|wound|scar|blemish|discolou?r|patch|abrasion|broken"
    r"|exposed|leak|soft",
    re.IGNORECASE,
)


def find_rule_violations(scan: ScanCreate) -> list[str]:
    """Return 'rule: sentence' for every broken rule; empty when the answer is OK."""
    texts = [*scan.observations, scan.selection_note, *scan.limitations]
    violations = []
    for sentence in _sentences(texts):
        if DISCLAIMER.search(sentence):
            continue
        for name, pattern in RULES:
            if pattern.search(sentence):
                violations.append(f"{name}: {sentence}")
    joined = " ".join(texts)
    if (
        scan.visible_condition in DEFECT_LABELS
        and SPOTS.search(joined)
        and not DAMAGE.search(joined)
    ):
        violations.append(
            f"spots_as_defect: {scan.visible_condition} supported only by spotting"
        )
    return violations


def _sentences(texts: list[str]) -> list[str]:
    return [
        part.strip()
        for text in texts
        for part in re.split(r"(?<=[.!?;])\s+", text)
        if part.strip()
    ]
