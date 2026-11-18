"""Prompts, answer schemas and fixed result texts for the two-pass ripeness add-ons.

Pass 1 names the fruit with add-on 0; pass 2 grades that fruit's stage with its
own add-on. The prompts and schemas are the ones the add-ons were trained and
tested with (round 29); change them only together with a new training round.
"""

# Add-on ids in the llama-server --lora order (see the Justfile model-server recipe).
LORA_IDS = {"pass1": 0, "banana": 1, "apple": 2, "tomato": 3}

# Third call (plain model, no image): the tool call that fetches the stored guide.
GUIDE_TOOL_NAME = "get_produce_guide"
GUIDE_SYSTEM = (
    "You help a shopper. Call get_produce_guide for the given fruit and stage."
)
GUIDE_USER = "Fruit: {fruit}. Stage: {ripeness}. Fetch the guide."

PASS1_PROMPT = """You are the first step of the RipeWise produce scanner.
Look at the photo and say which produce item it shows.
Answer with a single JSON object: {"produce": "banana" | "apple" | "tomato" | "none" | "unclear"}
- banana, apple or tomato: the photo clearly shows that fruit.
- none: the photo clearly shows none of these fruits (for example a car, person, shoe, landscape or another fruit).
- unclear: the photo is too blurry, dark or obstructed to tell.
Do not include any text outside the JSON object."""
PASS1_USER = "Which produce is in this photo?"
PASS1_ENUM = ["banana", "apple", "tomato", "none", "unclear"]
PASS1_FORMAT = {
    "type": "json_schema",
    "json_schema": {
        "name": "produce_id",
        "strict": True,
        "schema": {
            "type": "object",
            "properties": {"produce": {"type": "string", "enum": PASS1_ENUM}},
            "required": ["produce"],
            "additionalProperties": False,
        },
    },
}

STAGE_USER = "What is the ripeness stage?"
STAGE_ENUM = {
    "banana": ["unripe", "turning", "ripe", "overripe", "unclear"],
    "apple": ["immature", "semi-mature", "mature", "unclear"],
    "tomato": ["not_yet", "ready", "unclear"],
}
STAGE_DESC = {
    "banana": "Banana ripeness stages: 'unripe', 'turning', 'ripe', 'overripe'.",
    "apple": "Apple ripeness stages: 'immature', 'semi-mature', 'mature'.",
    "tomato": "Tomato ripeness stages: 'not_yet' (green or half-ripe) or 'ready' (fully ripe).",
}

# Add-on stage -> the app's four ripeness values.
STAGE_TO_RIPENESS = {
    "banana": {
        "unripe": "unripe",
        "turning": "turning",
        "ripe": "ripe",
        "overripe": "overripe",
    },
    "apple": {"immature": "unripe", "semi-mature": "turning", "mature": "ripe"},
    "tomato": {"not_yet": "unripe", "ready": "ripe"},
}


def stage_prompt(fruit: str) -> str:
    answers = " | ".join(f'"{x}"' for x in STAGE_ENUM[fruit])
    return f"""You are the ripeness step of the RipeWise produce scanner. The photo shows a {fruit}.
{STAGE_DESC[fruit]}
If the photo is too blurry or dark to judge, answer 'unclear'.
Answer with a single JSON object: {{"stage": {answers}}}
Do not include any text outside the JSON object."""


def stage_format(fruit: str) -> dict:
    return {
        "type": "json_schema",
        "json_schema": {
            "name": f"{fruit}_stage",
            "strict": True,
            "schema": {
                "type": "object",
                "properties": {"stage": {"type": "string", "enum": STAGE_ENUM[fruit]}},
                "required": ["stage"],
                "additionalProperties": False,
            },
        },
    }


# Fixed result texts, one per produce and app ripeness value.
CONDITION_LIMITATION = (
    "Visible condition (bruises, decay) is not checked by this model."
)
INSIDE_LIMITATION = "Firmness, taste and inside quality cannot be judged from a photo."
NO_OVERRIPE_LIMITATION = (
    "This model cannot report overripe {produce}s; a {produce} past its best "
    "may still be shown as ripe."
)

OBSERVATIONS = {
    "banana": {
        "unripe": "The peel looks mostly green.",
        "turning": "The peel shows a mix of green and yellow.",
        "ripe": "The peel looks mostly yellow.",
        "overripe": "The peel looks brown or heavily spotted.",
    },
    "apple": {
        "unripe": "The apple looks immature, with the colour of an early stage.",
        "turning": "The apple looks semi-mature, part way to full colour.",
        "ripe": "The apple looks mature, with full colour.",
    },
    "tomato": {
        "unripe": "The tomato looks green or only half-ripe.",
        "ripe": "The tomato looks fully ripe.",
    },
}
SELECTION_NOTES = {
    "banana": {
        "unripe": "The photo suggests an unripe banana; it needs a few more days.",
        "turning": "The photo suggests a banana that is turning ripe.",
        "ripe": "The photo suggests a ripe banana, ready to eat.",
        "overripe": "The photo suggests an overripe banana, best for baking.",
    },
    "apple": {
        "unripe": "The photo suggests an unripe apple.",
        "turning": "The photo suggests an apple that is turning ripe.",
        "ripe": "The photo suggests a ripe apple.",
    },
    "tomato": {
        "unripe": "The photo suggests a tomato that is not yet ripe.",
        "ripe": "The photo suggests a ripe tomato.",
    },
}


def result_texts(produce: str, ripeness: str) -> tuple[list[str], str, list[str]]:
    """Return (observations, selection_note, limitations) for an assessed scan."""
    limitations = [CONDITION_LIMITATION, INSIDE_LIMITATION]
    if produce != "banana":
        limitations.append(NO_OVERRIPE_LIMITATION.format(produce=produce))
    return (
        [OBSERVATIONS[produce][ripeness]],
        SELECTION_NOTES[produce][ripeness],
        limitations,
    )


UNSUPPORTED_TEXTS = (
    ["No banana, apple or tomato is visible in the photo."],
    "RipeWise can grade bananas, apples and tomatoes only.",
    ["Other items cannot be assessed."],
)
UNCLEAR_PHOTO_TEXTS = (
    ["The photo is too blurry, dark or blocked to tell what it shows."],
    "Take another photo in good light with the whole item in view.",
    ["No assessment is made from an unclear photo."],
)
UNCLEAR_STAGE_TEXTS = (
    ["The photo is too blurry or dark to judge the ripeness."],
    "Take another photo in good light with the whole item in view.",
    ["No ripeness stage is given for an unclear photo."],
)
