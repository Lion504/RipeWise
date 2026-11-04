# Product Vision

## Target users

Inexperienced grocery shoppers and produce buyers who cannot reliably judge the ripeness or visible condition of a banana (and later other produce) by eye. This includes first-time shoppers, people unfamiliar with a particular produce type, and anyone who wants a second opinion before choosing between items on the shelf.

## Problem

Shoppers frequently misjudge the ripeness stage or visible condition of produce because they lack the knowledge to interpret what they see — peel colour, spotting, and surface damage. Existing apps either give a generic buying verdict ("good to buy") without explanation, or require expert knowledge to interpret. Neither builds the buyer's own judgment.

## Value

RipeWise explains the visible evidence in plain language so the buyer can make their own selection decision. It is honest about what a camera cannot assess — internal quality, contamination, smell, firmness, or remaining shelf life — and aims to say "unclear" when visual evidence is insufficient. Visual observations are model-generated; reviewed guidance is source-cited when a guide lookup succeeds. Current model reliability remains a limitation, not a completed product guarantee.

The core interaction is:

> Open camera → photograph one banana → read visible observations, ripeness stage, visible condition, and what the camera cannot tell you → optionally browse history or look up nutrition facts.

## First-version scope

The first-version goal (end of Sprint 1) is a single end-to-end workflow; reliable real-model acceptance is still incomplete:

- A user photographs one banana.
- The backend sends the photo to a local Qwen 3.5 vision model via LangChain.
- The model calls a reviewed SQLite guide to look up stage-specific observations.
- The backend validates the response and stores the result.
- The user receives: ripeness stage, visible condition, structured observations, selection note, limitations, and an optional guide reference.

The Android mobile app provides the camera and result screen. The backend runs on a laptop over local Wi-Fi.

## Boundaries and honesty

| In scope (first version) | Explicitly out of scope |
|---|---|
| Visible ripeness stage (unripe / turning / ripe / overripe) | Food safety verdicts |
| Visible condition (no obvious defects / minor / major / possible decay) | Internal quality, firmness, smell |
| Reviewed guide lookup per stage and topic | Precise shelf-life predictions |
| Scan history with filter access | Automatic buying recommendations |
| Nutrition facts from Fruityvice | Continuous video or live overlay |
| Honest "unclear" or "unsupported" responses | Multi-produce coverage (Sprint 2+) |

## End-of-course scope

Reliable banana workflow plus **up to two additional produce types** (proposed: apple and tomato), each with its own reviewed guide and evaluation set. General fruit and vegetable coverage is the longer-term product direction, not an eight-week promise.

## If the idea changed

The original brainstorming idea and this first-version scope align. The main refinement made during Sprint 1 planning was to narrow the visible-only boundary more explicitly: RipeWise does not give food-safety verdicts, consumption-time recommendations, or buying decisions. These boundaries are specified in the system prompt and label rules; the API schema validates structure but cannot guarantee that generated advice follows them. See the rules in [`docs/BANANA_LABELS.md`](BANANA_LABELS.md).

