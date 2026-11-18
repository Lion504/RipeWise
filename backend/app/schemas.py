"""Shared result shapes from docs/API.md and docs/ASSESSMENT_LABELS.md."""

from typing import Literal, get_args

from pydantic import BaseModel, Field, model_validator

Produce = Literal["banana", "apple", "tomato"]
Status = Literal["assessed", "unclear", "unsupported"]
Ripeness = Literal["unripe", "turning", "ripe", "overripe"]
VisibleCondition = Literal[
    "no_obvious_defects", "minor_defects", "major_defects", "possible_decay"
]
InferenceMode = Literal["model", "mock"]
GuideStage = Literal["unripe", "turning", "ripe", "overripe", "any"]
GuideTopic = Literal["appearance", "storage", "uses", "defects"]

# The one list of supported items: each maps to the key of its stored guide.
PRODUCE_GUIDE_KEYS: dict[str, str] = {p: f"{p}-selection" for p in get_args(Produce)}

STATUSES = frozenset(get_args(Status))
RIPENESS_LABELS = frozenset(get_args(Ripeness))
CONDITION_LABELS = frozenset(get_args(VisibleCondition))
GUIDE_STAGES = frozenset(get_args(GuideStage))
GUIDE_TOPICS = frozenset(get_args(GuideTopic))


class GuideRef(BaseModel):
    id: str
    version: str


class Inference(BaseModel):
    mode: InferenceMode
    model: str | None
    duration_ms: int = Field(ge=0)

    @model_validator(mode="after")
    def _model_matches_mode(self) -> "Inference":
        if self.mode == "mock" and self.model is not None:
            raise ValueError("mock results have no model ID")
        if self.mode == "model" and not self.model:
            raise ValueError("model results require the served model ID")
        return self


class ScanCreate(BaseModel):
    """An assessment ready to store; the database assigns `id` and `created_at`."""

    status: Status
    produce: Produce | None
    ripeness: Ripeness | None
    visible_condition: VisibleCondition | None
    observations: list[str]
    selection_note: str
    limitations: list[str]
    guide: GuideRef | None
    inference: Inference

    @model_validator(mode="after")
    def _status_rules(self) -> "ScanCreate":
        labels = (self.ripeness, self.visible_condition)
        if self.status == "assessed":
            if self.produce is None or labels == (None, None):
                raise ValueError(
                    "assessed requires a recognized item and at least one label"
                )
            if None in labels and not any(text.strip() for text in self.limitations):
                raise ValueError("an undetermined dimension requires a limitation")
        elif labels != (None, None):
            raise ValueError(f"{self.status} results cannot contain assessment labels")
        if self.status == "unsupported" and (
            self.produce is not None or self.guide is not None
        ):
            raise ValueError("unsupported results have no item or guide")
        return self


class Scan(ScanCreate):
    id: str
    created_at: str


class GuideSource(BaseModel):
    title: str
    url: str
    accessed_at: str


class Guide(BaseModel):
    id: str
    version: str
    produce: Produce
    title: str
    points: list[str]
    sources: list[GuideSource]


class GuidePoint(BaseModel):
    """One reviewed guide statement with the source that supports it."""

    guide: GuideRef
    stage: GuideStage
    topic: GuideTopic
    text: str
    source: GuideSource


class ScanHistoryResponse(BaseModel):
    items: list[Scan]
    total: int = Field(ge=0)
    limit: int = Field(ge=1, le=100)
    offset: int = Field(ge=0)
