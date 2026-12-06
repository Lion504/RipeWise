"""Tests for the recipe RAG shown after a scan: corpus, retrieval, suggestion, API."""

import anyio
import pytest
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage

from app.config import Settings, get_settings
from app.main import create_app
from app.services import recipes as recipes_service
from app.services.recipes import (
    STAGES,
    RecipeIndex,
    load_recipes,
    suggest_recipes,
    template_suggestion,
)

MOCK = Settings(model_mode="mock", rag_embedding_base_url=None)
MODEL = Settings(model_mode="model", rag_embedding_base_url=None)


@pytest.fixture(scope="module")
def recipes():
    return load_recipes()


@pytest.fixture
def client():
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: MOCK
    return TestClient(app)


@pytest.fixture(autouse=True)
def empty_suggestion_cache():
    recipes_service._suggestions.clear()
    yield
    recipes_service._suggestions.clear()


class FakeModel:
    def __init__(self, reply: str = "", error: Exception | None = None):
        self.reply, self.error, self.messages, self.calls = reply, error, None, 0

    async def ainvoke(self, messages):
        self.calls += 1
        self.messages = messages
        if self.error:
            raise self.error
        return AIMessage(content=self.reply)


# --- Corpus -----------------------------------------------------------------


def test_corpus_has_every_recipe_with_all_fields(recipes):
    assert len(recipes) == 25
    assert {r.produce for r in recipes} == {"banana", "apple", "tomato"}
    for r in recipes:
        assert r.stage in STAGES
        assert r.name and r.time and r.serves and r.why
        assert r.ingredients and r.steps
    assert len({r.id for r in recipes}) == len(recipes)


def test_every_fruit_has_a_recipe_for_every_stage(recipes):
    for fruit in ("banana", "apple", "tomato"):
        assert {r.stage for r in recipes if r.produce == fruit} == set(STAGES)


def test_recipe_text_does_not_leak_the_next_section(recipes):
    bread = next(r for r in recipes if r.name == "Classic banana bread")
    assert "## Recipe" not in bread.text
    assert bread.steps[0].startswith("Heat the oven")


# --- Retrieval ----------------------------------------------------------------


def test_filter_returns_only_the_scanned_item_and_stage(recipes):
    hits, how = RecipeIndex(recipes).search("banana", "overripe", limit=10)
    assert how == "filter"
    assert {r.name for r, _ in hits} == {
        "Classic banana bread",
        "Two-ingredient banana pancakes",
        "Banana smoothie",
    }


def test_notes_rank_recipes_but_never_cross_the_filter(recipes):
    hits, how = RecipeIndex(recipes).search("tomato", "unripe", "fried and crispy")
    assert how == "keyword"
    assert hits[0][0].name == "Fried green tomatoes"
    assert all(r.produce == "tomato" and r.stage == "unripe" for r, _ in hits)


def test_embeddings_are_used_when_available_and_fall_back_when_not(recipes):
    def embed_documents(texts):
        return [[1.0, 0.0] if "smoothie" in t.lower() else [0.0, 1.0] for t in texts]

    index = RecipeIndex(recipes, embed_documents, lambda q: [1.0, 0.0])
    hits, how = index.search("banana", "overripe", "a drink")
    assert how == "embedding"
    assert hits[0][0].name == "Banana smoothie"

    def broken(_):
        raise ConnectionError("embedding server is down")

    hits, how = RecipeIndex(recipes, broken, broken).search("banana", "ripe", "oats")
    assert how == "keyword"
    assert hits


# --- Suggestion (generation) ----------------------------------------------------


def test_template_suggestion_names_every_recipe_and_gives_no_safety_verdict():
    text = template_suggestion(
        "banana", "overripe", [{"name": "Banana bread"}, {"name": "Smoothie"}]
    )
    assert text == "Your banana is overripe. Good matches: Banana bread or Smoothie."
    assert "safe" not in text.lower()


def test_model_suggestion_uses_only_the_retrieved_recipes():
    llm = FakeModel("<think>hmm</think>  Overripe bananas are\nperfect for bread.")
    result = anyio.run(lambda: suggest_recipes(MODEL, "banana", "overripe", llm=llm))
    assert result["generated_by"] == "model"
    assert result["suggestion"] == "Overripe bananas are perfect for bread."
    prompt = llm.messages[-1].content
    assert "Classic banana bread" in prompt
    assert "Green banana curry" not in prompt  # other stages are never sent


def test_model_failure_falls_back_to_the_template_and_keeps_the_recipes():
    llm = FakeModel(error=TimeoutError("model is slow"))
    result = anyio.run(lambda: suggest_recipes(MODEL, "apple", "ripe", llm=llm))
    assert result["generated_by"] == "template"
    assert result["suggestion"].startswith("Your apple is ripe.")
    assert result["count"] == 2


def test_model_suggestion_is_cached_per_scan_result(monkeypatch):
    llm = FakeModel("Try the apple pie.")
    monkeypatch.setattr(recipes_service, "_build_chat_model", lambda settings: llm)
    first = anyio.run(lambda: suggest_recipes(MODEL, "apple", "turning"))
    second = anyio.run(lambda: suggest_recipes(MODEL, "apple", "turning"))
    assert first["suggestion"] == second["suggestion"] == "Try the apple pie."
    assert llm.calls == 1


# --- API ----------------------------------------------------------------------


def test_recipes_endpoint_returns_recipes_and_a_suggestion(client):
    response = client.get(
        "/api/v1/recipes", params={"produce": "banana", "stage": "overripe"}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["count"] == 3
    assert data["retrieval"] == "filter"
    assert data["generated_by"] == "template"
    assert all(r["stage"] == "overripe" for r in data["recipes"])
    assert all(r["name"] in data["suggestion"] for r in data["recipes"])
    assert "not food safety" in data["note"]


@pytest.mark.parametrize(
    "params",
    [
        {"produce": "banana"},
        {"produce": "mango", "stage": "ripe"},
        {"produce": "apple", "stage": "rotten"},
    ],
)
def test_recipes_endpoint_needs_a_valid_item_and_stage(client, params):
    assert client.get("/api/v1/recipes", params=params).status_code == 422


def test_recipes_endpoint_ranks_by_scan_notes(client):
    params = {"produce": "tomato", "stage": "unripe", "notes": "pickled", "limit": 1}
    data = client.get("/api/v1/recipes", params=params).json()
    assert data["retrieval"] == "keyword"
    assert data["recipes"][0]["name"] == "Quick pickled green tomatoes"


def test_model_lists_are_turned_into_plain_sentences():
    clean = recipes_service._clean
    assert (
        clean("1. Apple pie: tart. 2. Baked apples: soft.")
        == "Apple pie: tart. Baked apples: soft."
    )
    assert clean("- Apple pie\n- Baked apples") == "Apple pie. Baked apples."
    assert clean("Bake it for 2 hours. Serve 4.") == "Bake it for 2 hours. Serve 4."


def test_eval_accepts_short_recipe_names_but_not_other_recipes():
    from app.eval_recipes import mentions

    text = "make a tomato sauce or soup"
    assert mentions("Simple tomato sauce", text)
    assert mentions("Tomato soup", text)
    assert not mentions("Tomato and basil salad", text)
    assert mentions("Boiled green bananas", "boil whole green bananas")
