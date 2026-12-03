"""Recipe suggestions after a scan, using RAG over the corpus in data/recipes/.

1. Retrieve: each `## Recipe:` section of a fruit file is one chunk. The scan's
   item and ripeness stage filter the chunks. Optional scan notes (for example
   "brown spots, very soft") rank what is left: by meaning with an embedding
   model behind an OpenAI-compatible endpoint when RAG_EMBEDDING_BASE_URL is
   set, otherwise by word overlap. Ranking matters once the corpus grows.
2. Generate: Qwen writes a short suggestion from the retrieved recipes only.
   In mock mode, or if the model is unavailable, a template is used instead.

There is no chat: the app asks for suggestions right after a scan. Recipes are
about taste and texture, never food safety (see the corpus README).
"""

import logging
import math
import re
import time
from collections import Counter
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

import anyio
from langchain_core.messages import HumanMessage, SystemMessage

from app.config import REPO_ROOT, Settings
from app.services.inference import _ask_model, _build_chat_model

logger = logging.getLogger(__name__)

RECIPES_DIR = REPO_ROOT / "data" / "recipes"
FRUIT_FILES = ("banana.md", "apple.md", "tomato.md")
STAGES = ("unripe", "turning", "ripe", "overripe")

Retrieval = Literal["filter", "keyword", "embedding"]

# How long keyword ranking stands in after the embedding server fails.
EMBEDDING_RETRY_SECONDS = 60.0

FOOD_SAFETY_NOTE = (
    "These recipes are about taste and texture, not food safety. A photo cannot "
    "tell if fruit is safe to eat: throw away fruit with mould, a sour or "
    "fermented smell, or leaking liquid."
)

_STOPWORDS = frozenset(
    """a an and are as at be but by can could do does for from have how i if in
    into is it its me my of on or our so some something that the their them then
    there these they this to too up use used want was we what when where which
    who why will with without you your make made making recipe recipes""".split()
)


@dataclass(frozen=True)
class Recipe:
    """One recipe chunk with the metadata used for filtering."""

    id: str
    produce: str
    name: str
    stage: str
    time: str
    serves: str
    why: str
    ingredients: tuple[str, ...]
    steps: tuple[str, ...]
    text: str = field(repr=False)

    def as_dict(self, score: float | None = None) -> dict[str, Any]:
        result: dict[str, Any] = {
            "id": self.id,
            "produce": self.produce,
            "name": self.name,
            "stage": self.stage,
            "time": self.time,
            "serves": self.serves,
            "why_this_stage": self.why,
            "ingredients": list(self.ingredients),
            "steps": list(self.steps),
        }
        if score is not None:
            result["score"] = round(score, 4)
        return result


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def _field(section: str, label: str) -> str:
    match = re.search(rf"\*\*{label}:\*\*\s*(.+)", section)
    if not match:
        raise ValueError(f"recipe section is missing the '{label}' field")
    return match.group(1).strip()


def _block(section: str, title: str) -> tuple[str, ...]:
    """The list lines under a bold heading like **Ingredients**."""
    match = re.search(rf"\*\*{title}\*\*\s*\n(.*?)(?:\n\s*\n|\Z)", section, re.S)
    if not match:
        raise ValueError(f"recipe section is missing the '{title}' list")
    lines = []
    for line in match.group(1).splitlines():
        line = re.sub(r"^\s*(?:[-*]|\d+\.)\s*", "", line).strip()
        if line:
            lines.append(line)
    return tuple(lines)


def parse_recipe_file(path: Path) -> list[Recipe]:
    """Split one fruit file into recipes, one per `## Recipe:` heading."""
    text = path.read_text(encoding="utf-8")
    front = re.match(r"---\s*\n(.*?)\n---", text, re.S)
    fruit = re.search(r"^fruit:\s*(\w+)", front.group(1), re.M) if front else None
    produce = fruit.group(1) if fruit else path.stem

    recipes = []
    for chunk in re.split(r"^## Recipe:\s*", text, flags=re.M)[1:]:
        name, _, body = chunk.partition("\n")
        section = body.split("\n---", 1)[0]
        name = name.strip()
        stage = _field(section, "Stage")
        if stage not in STAGES:
            raise ValueError(f"{path.name}: '{name}' has unknown stage '{stage}'")
        recipes.append(
            Recipe(
                id=f"{produce}-{_slug(name)}",
                produce=produce,
                name=name,
                stage=stage,
                time=_field(section, "Time"),
                serves=_field(section, "Serves"),
                why=_field(section, "Why this stage"),
                ingredients=_block(section, "Ingredients"),
                steps=_block(section, "Steps"),
                text=f"{name}. {produce}, {stage}.\n{section.strip()}",
            )
        )
    return recipes


def load_recipes(directory: Path = RECIPES_DIR) -> list[Recipe]:
    """Load every recipe in the corpus, in file order."""
    recipes: list[Recipe] = []
    for name in FRUIT_FILES:
        path = directory / name
        if path.exists():
            recipes.extend(parse_recipe_file(path))
    return recipes


def _tokens(text: str) -> list[str]:
    words = re.findall(r"[a-z]+", text.lower())
    out = []
    for word in words:
        if word in _STOPWORDS or len(word) < 2:
            continue
        # Very light stemming so "bananas"/"banana" and "baking"/"bake" meet.
        for suffix in ("ing", "es", "s"):
            if word.endswith(suffix) and len(word) - len(suffix) >= 3:
                word = word[: -len(suffix)]
                break
        out.append(word)
    return out


class RecipeIndex:
    """Filter-then-rank search over the recipe corpus."""

    def __init__(
        self,
        recipes: list[Recipe],
        embed_documents: Any = None,
        embed_query: Any = None,
    ) -> None:
        self.recipes = recipes
        self._embed_documents = embed_documents
        self._embed_query = embed_query
        self._doc_vectors: list[list[float]] | None = None
        # After a failed embedding call, use keywords for a while instead of
        # waiting on the same broken server for every request.
        self._embedding_down_until = 0.0

        # TF-IDF over name (counted twice), why-this-stage, ingredients and steps.
        self._doc_terms = [
            Counter(_tokens(f"{r.name} {r.name} {r.why} {r.text}")) for r in recipes
        ]
        df = Counter(term for terms in self._doc_terms for term in terms)
        n = max(len(recipes), 1)
        self._idf = {
            term: math.log((1 + n) / (1 + count)) + 1 for term, count in df.items()
        }
        self._doc_weights = [self._weights(terms) for terms in self._doc_terms]

    def _weights(self, terms: Counter) -> dict[str, float]:
        weights = {t: c * self._idf.get(t, 0.0) for t, c in terms.items()}
        norm = math.sqrt(sum(w * w for w in weights.values())) or 1.0
        return {t: w / norm for t, w in weights.items()}

    def _keyword_scores(self, question: str, rows: list[int]) -> list[float]:
        query = self._weights(Counter(_tokens(question)))
        return [
            sum(w * self._doc_weights[i].get(t, 0.0) for t, w in query.items())
            for i in rows
        ]

    def _embedding_scores(self, question: str, rows: list[int]) -> list[float] | None:
        if self._embed_documents is None or self._embed_query is None:
            return None
        if time.monotonic() < self._embedding_down_until:
            return None
        try:
            if self._doc_vectors is None:
                self._doc_vectors = self._embed_documents(
                    [r.text for r in self.recipes]
                )
            query = self._embed_query(question)
        except Exception as exc:  # the embedding server is optional
            logger.warning("Embedding search unavailable, using keywords: %s", exc)
            self._embedding_down_until = time.monotonic() + EMBEDDING_RETRY_SECONDS
            return None
        return [_cosine(query, self._doc_vectors[i]) for i in rows]

    def search(
        self,
        produce: str | None = None,
        stage: str | None = None,
        notes: str | None = None,
        limit: int = 3,
    ) -> tuple[list[tuple[Recipe, float | None]], Retrieval]:
        """Filter by item and stage; with notes, rank by them. Best first."""
        rows = [
            i
            for i, r in enumerate(self.recipes)
            if (produce is None or r.produce == produce)
            and (stage is None or r.stage == stage)
        ]
        notes = (notes or "").strip()
        if not notes:
            return [(self.recipes[i], None) for i in rows[:limit]], "filter"

        scores = self._embedding_scores(notes, rows)
        retrieval: Retrieval = "embedding"
        if scores is None:
            scores = self._keyword_scores(notes, rows)
            retrieval = "keyword"

        ranked = sorted(zip(rows, scores), key=lambda pair: pair[1], reverse=True)
        return [(self.recipes[i], s) for i, s in ranked[:limit]], retrieval


def _cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    norm = math.sqrt(sum(x * x for x in a)) * math.sqrt(sum(y * y for y in b))
    return dot / norm if norm else 0.0


def _embedding_functions(settings: Settings) -> tuple[Any, Any]:
    if not settings.rag_embedding_base_url:
        return None, None
    from langchain_openai import OpenAIEmbeddings

    embeddings = OpenAIEmbeddings(
        base_url=settings.rag_embedding_base_url,
        api_key=settings.model_api_key or "not-needed",
        model=settings.rag_embedding_model,
        check_embedding_ctx_length=False,  # llama.cpp takes plain text
        max_retries=0,
        timeout=30,
    )
    return embeddings.embed_documents, embeddings.embed_query


@lru_cache
def _cached_index(base_url: str | None, model: str, api_key: str | None) -> RecipeIndex:
    settings = Settings(
        rag_embedding_base_url=base_url,
        rag_embedding_model=model,
        model_api_key=api_key,
    )
    return RecipeIndex(load_recipes(), *_embedding_functions(settings))


def get_recipe_index(settings: Settings) -> RecipeIndex:
    """The shared index for these settings, built once."""
    return _cached_index(
        settings.rag_embedding_base_url,
        settings.rag_embedding_model,
        settings.model_api_key,
    )


SUGGESTION_PROMPT = (
    "You are RipeWise. A user just scanned their produce. Write a short "
    "suggestion of what to make with it, using ONLY the recipes given.\n"
    "Rules:\n"
    "1. Name one to three of the given recipes exactly as written and say "
    "briefly why the ripeness stage suits them.\n"
    "2. Never invent recipes, ingredients or steps.\n"
    "3. Never say whether the food is safe to eat.\n"
    "4. One or two sentences, under 50 words. No lists, no headings."
)


# The suggestion is one or two sentences, so the model answers directly:
# thinking took 8 to 10 seconds here and about one second without it.
SUGGESTION_MAX_TOKENS = 120


def _suggestion_model(settings: Settings) -> Any:
    """The chat client for the suggestion: thinking off and a short answer."""
    return _build_chat_model(
        settings.model_copy(
            update={"model_thinking": False, "model_max_tokens": SUGGESTION_MAX_TOKENS}
        )
    )


def _recipe_context(recipes: list[dict[str, Any]]) -> str:
    return "\n".join(
        f"- {r['name']} ({r['time']}): {r['why_this_stage']}" for r in recipes
    )


def _join_names(names: list[str]) -> str:
    if len(names) <= 1:
        return "".join(names)
    return f"{', '.join(names[:-1])} or {names[-1]}"


def template_suggestion(produce: str, stage: str, recipes: list[dict[str, Any]]) -> str:
    """Suggestion built from the retrieved recipes without a model."""
    if not recipes:
        return f"No stored recipe matches a {stage} {produce} yet."
    names = _join_names([r["name"] for r in recipes])
    label = "Good match" if len(recipes) == 1 else "Good matches"
    return f"Your {produce} is {stage}. {label}: {names}."


def _clean(text: str) -> str:
    """Drop thinking, and turn list items ("1. ", "- ") into plain sentences."""
    text = re.sub(r"<think>.*?</think>", "", text or "", flags=re.S)
    text = re.sub(r"(?<=[.:;!?])[ \t]+\d+[.)][ \t]+", "\n", text)  # "… 2. Item"
    lines = []
    for line in text.splitlines():
        item = re.sub(r"^\s*(?:[-*\u2022]|\d+[.)])\s+", "", line).strip()
        if item and item != line.strip() and item[-1] not in ".!?":
            item += "."  # a list item becomes a sentence
        if item:
            lines.append(item)
    return " ".join(" ".join(lines).split())


# A model reply is shown only when it passes these checks; otherwise the
# template is used. The prompt asks for the same, but a small model does not
# always follow it.
# Same words as the phone's check (mobile/src/ideas/suggestion.ts).
SAFETY_VERDICT = re.compile(
    r"\b(safe to eat|is safe|not safe|unsafe|spoiled|rotten)\b", re.I
)
MAX_SUGGESTION_WORDS = 60

# Words a short reference to a recipe can leave out: "tomato sauce" still
# means "Simple tomato sauce".
_OPTIONAL = {
    "a",
    "and",
    "with",
    "the",
    "simple",
    "classic",
    "quick",
    "homemade",
    "two",
    "ingredient",
}


def _word_list(text: str) -> list[str]:
    """Lower-case words in order, with a light stem, so "boil" meets "Boiled"."""
    return [_stem(word) for word in re.findall(r"[a-z]+", text.lower())]


def _stem(word: str) -> str:
    """Bring singular, plural and past forms together: "apples"/"apple",
    "baked"/"bake", "bites"/"bite" and "tomatoes"/"tomato" meet, while
    "apple" and "applesauce" stay apart."""
    if word.endswith(("ches", "shes", "sses", "xes", "zes", "oes")):
        word = word[:-2]
    elif word.endswith("ed") and len(word) >= 5:
        word = word[:-2]
    elif word.endswith("s") and not word.endswith("ss") and len(word) >= 4:
        word = word[:-1]
    if word.endswith("e") and len(word) >= 4:
        word = word[:-1]
    return word


def _words(text: str) -> set[str]:
    return set(_word_list(text))


def _optional_stems() -> set[str]:
    return {_stem(word) for word in _OPTIONAL}


def mentions(name: str, text: str) -> bool:
    """True when every key word of a recipe name appears in the text."""
    return _words(name) - _optional_stems() <= _words(text)


def names_as_phrase(name: str, text: str) -> bool:
    """True when the key words of a recipe name appear together and in order.

    Stricter than mentions(): "a smoothie, or the banana bowl" does not name
    "Banana smoothie", although both words are there.
    """
    optional = _optional_stems()
    key = [w for w in _word_list(name) if w not in optional]
    words = [w for w in _word_list(text) if w not in optional]
    return bool(key) and any(
        words[i : i + len(key)] == key for i in range(len(words) - len(key) + 1)
    )


def suggestion_problem(
    text: str, retrieved: list[dict[str, Any]], all_names: set[str]
) -> str | None:
    """Why a model suggestion cannot be shown, or None when it can."""
    if not text:
        return "empty"
    if "<think>" in text or "</think>" in text:
        return "unfinished thinking"
    if SAFETY_VERDICT.search(text):
        return "food-safety verdict"
    if len(text.split()) >= MAX_SUGGESTION_WORDS:
        return "too long"
    names = {r["name"] for r in retrieved}
    if not any(mentions(name, text) for name in names):
        return "names no retrieved recipe"
    if any(names_as_phrase(name, text) for name in all_names - names):
        return "names a recipe that was not retrieved"
    return None


_suggestions: dict[tuple, str] = {}


async def suggest_recipes(
    settings: Settings,
    produce: str,
    stage: str,
    notes: str | None = None,
    limit: int = 3,
    llm: Any = None,
) -> dict[str, Any]:
    """Retrieve recipes for a scan result and add a short generated suggestion.

    The recipe cards are always returned. The suggestion comes from Qwen in
    model mode and from a template in mock mode or when the model fails, so a
    slow or stopped model never hides the recipes.
    """
    # Loading the corpus and the optional embedding call are blocking work, so
    # they run in a worker thread and never hold up other requests.
    index = await anyio.to_thread.run_sync(get_recipe_index, settings)
    hits, retrieval = await anyio.to_thread.run_sync(
        index.search, produce, stage, notes, limit
    )
    recipes = [recipe.as_dict(score) for recipe, score in hits]
    suggestion = template_suggestion(produce, stage, recipes)
    generated_by = "template"

    if recipes and (settings.model_mode == "model" or llm is not None):
        key = (produce, stage, notes, tuple(r["id"] for r in recipes))
        if llm is None and key in _suggestions:
            suggestion, generated_by = _suggestions[key], "model"
        else:
            try:
                reply = await _ask_model(
                    llm or _suggestion_model(settings),
                    [
                        SystemMessage(content=SUGGESTION_PROMPT),
                        HumanMessage(
                            content=f"Scanned item: {produce}, ripeness: {stage}."
                            + (f" Scan notes: {notes}." if notes else "")
                            + f"\nRecipes:\n{_recipe_context(recipes)}"
                        ),
                    ],
                )
                text = _clean(reply.content)
            except Exception as exc:  # recipes still show without the sentence
                logger.warning("Recipe suggestion fell back to the template: %s", exc)
                text = ""
            problem = suggestion_problem(text, recipes, {r.name for r in index.recipes})
            if problem and text:
                # Only the start of the reply: it can quote the user's notes.
                logger.warning("Model suggestion not used (%s): %r", problem, text[:80])
            if not problem:
                suggestion, generated_by = text, "model"
                if llm is None:
                    _suggestions[key] = text

    return {
        "produce": produce,
        "stage": stage,
        "suggestion": suggestion,
        "generated_by": generated_by,
        "retrieval": retrieval,
        "count": len(recipes),
        "recipes": recipes,
        "note": FOOD_SAFETY_NOTE,
    }
