# Recipe corpus for RAG

One Markdown file per fruit: `banana.md`, `tomato.md`, `apple.md`.

## Layout

- Each file starts with YAML front matter (`fruit`, `stages`).
- Each recipe is one `## Recipe: <name>` section, separated by `---`. Split on that heading to get one chunk per recipe.
- Every recipe has the same fields in the same order: **Stage**, **Time**, **Serves**, **Why this stage**, **Ingredients**, **Steps**.
- **Stage** uses the app's labels from `backend/app/schemas.py`: `unripe`, `turning`, `ripe`, `overripe`. Use it as a metadata filter so a scan result pulls recipes for that stage.
- The `## How ripeness changes ...` section in each file is general guidance, not a recipe.

## Model coverage

- Banana: the model reports all four stages.
- Apple: the model reports `unripe`, `turning`, `ripe` (no `overripe`).
- Tomato: the model reports `unripe`, `ripe` only.

The extra stages are still covered so the assistant can answer when a user describes the fruit in words.

## Food safety

Each file says the recipes are about taste and texture, not food safety. This matches the rule in `backend/app/model.py` that the assistant never gives a food-safety verdict.
