import { describe, expect, test } from "bun:test";
import { sampleIdeas } from "../src/ideas/sampleIdeas";
import {
  buildSuggestionPrompt,
  checkSuggestion,
  cleanSuggestion,
  resolveSuggestion,
  templateSuggestion,
} from "../src/ideas/suggestion";
import type { Produce, Ripeness } from "../src/types";

const recipesFor = (produce: Produce, stage: Ripeness) =>
  sampleIdeas.filter((i) => i.produce === produce && i.stage === stage);
const think = "<think>\n\n</think>\n\n";

// Raw phone output from the feasibility test (phone.log).
const PHONE = {
  bananaRipe0:
    think +
    "1. Banana and oat breakfast bowl: A ripe banana provides enough sweetness for the bowl without needing extra sugar.\n2. Frozen banana bites: These are firm enough to slice cleanly while remaining sweet.",
  bananaOverripe:
    think +
    "Overripe bananas are perfect for making banana pancakes because they mashes smoothly and bind the eggs without flour.",
  tomatoRipe:
    think +
    "1. Tomato and basil salad: Ripe tomatoes provide the necessary sweetness and juice for a fresh, raw salad.\n2. Tomato bruschetta: Ripe tomatoes create a juicy, sweet topping that soaks into the toast.",
};
// Sentences from the server-model evaluation (eval.json).
const EVAL = {
  bananaUnripe:
    "Since the banana is unripe, you can make a **Green banana curry** (35 minutes) or **Boiled green bananas** (25 minutes) to use them as a side dish.",
  appleUnripe:
    "Since the apple is unripe, make a jelly to preserve its crisp texture and balance the sweetness.",
  appleOverripe:
    "Since the apple is overripe, you can make apple crumble or apple muffins. The soft texture of overripe apples allows them to caramelize quickly in the oven or bake, creating a jammy, sweet texture that is perfect for these recipes.",
  tomatoUnripe:
    "Fried green tomatoes: The firmness ensures the coating stays crisp without turning mushy, making the tartness perfect for a crisp coating. Green tomato chutney: The long cooking time holds the shape, and the sourness balances the sugar well. Quick pickled green tomatoes: The crunchy texture is maintained by the pickling process.",
};

// The base model's reply on a Mac with the phone's exact request (temperature
// 0, thinking off), 5 Dec 2026.
const MAC = {
  bananaUnripe:
    "Since the banana is unripe, you can make a **Green banana curry** (35 minutes) or **Boiled green bananas** (25 minutes). The unripe stage provides the necessary firmness and texture that these specific recipes rely on, ensuring the food holds together well without falling apart.",
};

describe("prompt", () => {
  test("is the backend's prompt and recipe lines", () => {
    const { system, user } = buildSuggestionPrompt(
      "banana",
      "ripe",
      recipesFor("banana", "ripe"),
    );
    expect(system).toStartWith("You are RipeWise. A user just scanned");
    expect(system).toContain("One or two sentences, under 50 words.");
    expect(user).toBe(
      "Scanned item: banana, ripeness: ripe.\nRecipes:\n" +
        "- Banana and oat breakfast bowl (10 minutes): a ripe banana is sweet enough that the bowl needs no extra sugar.\n" +
        "- Frozen banana bites (15 minutes plus 2 hours freezing): ripe bananas are sweet but still firm enough to slice cleanly.",
    );
  });
});

describe("templateSuggestion", () => {
  test("matches the backend sentence", () => {
    expect(
      templateSuggestion(
        "banana",
        "overripe",
        recipesFor("banana", "overripe"),
      ),
    ).toBe(
      "Your banana is overripe. Good matches: Classic banana bread, Two-ingredient banana pancakes or Banana smoothie.",
    );
    expect(templateSuggestion("apple", "ripe", [{ name: "Apple pie" }])).toBe(
      "Your apple is ripe. Good match: Apple pie.",
    );
    expect(templateSuggestion("apple", "ripe", [])).toBe(
      "No stored recipe matches a ripe apple yet.",
    );
  });
});

describe("cleanSuggestion", () => {
  test("drops the empty thinking block and list numbers", () => {
    expect(cleanSuggestion(PHONE.bananaRipe0)).toBe(
      "Banana and oat breakfast bowl: A ripe banana provides enough sweetness for the bowl without needing extra sugar. Frozen banana bites: These are firm enough to slice cleanly while remaining sweet.",
    );
    expect(cleanSuggestion(PHONE.bananaOverripe)).toBe(
      "Overripe bananas are perfect for making banana pancakes because they mashes smoothly and bind the eggs without flour.",
    );
  });
  test("strips markdown bold", () => {
    expect(cleanSuggestion(EVAL.bananaUnripe)).not.toContain("*");
    expect(cleanSuggestion(EVAL.bananaUnripe)).toContain(
      "Green banana curry (35 minutes)",
    );
  });
  test("rejects unfinished thinking and empty text", () => {
    expect(cleanSuggestion("<think>Let me see the recipes")).toBe("");
    expect(cleanSuggestion("text</think> more")).toBe("");
    expect(cleanSuggestion(think)).toBe("");
    expect(cleanSuggestion(null)).toBe("");
  });
  test("keeps a list of at most two short sentences", () => {
    expect(cleanSuggestion("1. Banana bread: Soft.\n2. Smoothie: Sweet")).toBe(
      "Banana bread: Soft. Smoothie: Sweet.",
    );
    expect(cleanSuggestion("- Banana bread is soft.")).toBe(
      "Banana bread is soft.",
    );
    expect(cleanSuggestion("1. Banana bread. 2. Smoothie.")).toBe(
      "Banana bread. Smoothie.",
    );
  });
  test("rejects a list that is too long", () => {
    expect(cleanSuggestion("1. A.\n2. B.\n3. C.")).toBe("");
    expect(cleanSuggestion("1. One. Two. Three.\n2. Four.")).toBe("");
  });
});

describe("checkSuggestion", () => {
  const apple = recipesFor("apple", "unripe");
  test("passes a sentence that names a retrieved recipe", () => {
    expect(
      checkSuggestion(
        "Banana smoothie is great here.",
        recipesFor("banana", "overripe"),
      ),
    ).toBeNull();
  });
  test("a short reference counts only if the distinctive word matches", () => {
    expect(checkSuggestion(EVAL.appleUnripe, apple)).toBeNull();
    expect(
      checkSuggestion(
        "Make a green apple dessert for the unripe fruit.",
        apple,
      ),
    ).toBe("names no retrieved recipe");
    expect(checkSuggestion("Make a compote.", apple)).toBe(
      "names no retrieved recipe",
    );
  });
  test("a cooking word alone does not name a recipe", () => {
    const tomato = recipesFor("tomato", "unripe");
    expect(tomato.map((i) => i.name)).toContain("Quick pickled green tomatoes");
    const text =
      "Since the tomatoes are unripe, you can make them crunchy by frying them in oil to crisp the skin, or pickle them for a long time to keep them firm.";
    expect(checkSuggestion(text, tomato)).toBe("names no retrieved recipe");
    expect(
      checkSuggestion(
        "Try quick pickled green tomatoes for a crunchy bite.",
        tomato,
      ),
    ).toBeNull();
  });
  test("rejects a recipe from another fruit or stage", () => {
    const ripe = recipesFor("banana", "ripe");
    expect(
      checkSuggestion("Frozen banana bites or banana pancakes.", ripe),
    ).toBe("names another recipe");
    expect(
      checkSuggestion("Frozen banana bites, or a Tomato soup.", ripe),
    ).toBe("names another recipe");
    expect(checkSuggestion("Frozen banana bites, or an apple pie.", ripe)).toBe(
      "names another recipe",
    );
  });
  test("rejects a food-safety verdict", () => {
    for (const verdict of [
      "Frozen banana bites. It is safe to eat.",
      "Frozen banana bites. This fruit is unsafe.",
      "Frozen banana bites, as the fruit is rotten.",
    ])
      expect(checkSuggestion(verdict, recipesFor("banana", "ripe"))).toBe(
        "food-safety verdict",
      );
  });
  test("rejects empty, unfinished thinking and long text", () => {
    const ripe = recipesFor("banana", "ripe");
    expect(checkSuggestion("", ripe)).toBe("empty");
    expect(checkSuggestion("</think> Frozen banana bites", ripe)).toBe(
      "unfinished thinking",
    );
    expect(
      checkSuggestion(`Frozen banana bites. ${"x ".repeat(120)}`, ripe),
    ).toBe("too long");
  });
});

describe("resolveSuggestion with real model output", () => {
  const run = (raw: string, produce: Produce, stage: Ripeness) =>
    resolveSuggestion(raw, produce, stage, recipesFor(produce, stage));
  test("phone output that follows the rules is shown", () => {
    for (const [raw, produce, stage] of [
      [PHONE.bananaRipe0, "banana", "ripe"],
      [PHONE.bananaOverripe, "banana", "overripe"],
      [PHONE.tomatoRipe, "tomato", "ripe"],
    ] as const) {
      const out = run(raw, produce, stage);
      expect(out.problem).toBeNull();
      expect(out.source).toBe("model");
      expect(out.text.split(/\s+/).length).toBeLessThan(60);
    }
  });
  test("evaluation sentences", () => {
    expect(run(EVAL.bananaUnripe, "banana", "unripe").source).toBe("model");
    expect(run(EVAL.appleUnripe, "apple", "unripe").source).toBe("model");
    expect(run(EVAL.appleOverripe, "apple", "overripe").source).toBe("model");
  });
  test("a long reply under 60 words is shown, as on the server", () => {
    // 51 words, 330 characters: the old 240-character limit dropped it.
    expect(run(EVAL.tomatoUnripe, "tomato", "unripe").source).toBe("model");
    // The base model's reply for banana/unripe (274 characters, 45 words).
    expect(run(MAC.bananaUnripe, "banana", "unripe").source).toBe("model");
  });
  test("59 words is shown and 60 words is not, as on the server", () => {
    const words = (n: number) =>
      `Make Frozen banana bites ${"now ".repeat(n - 4)}`.trim() + ".";
    const ripe = recipesFor("banana", "ripe");
    expect(words(59).split(/\s+/)).toHaveLength(59);
    expect(checkSuggestion(words(59), ripe)).toBeNull();
    expect(checkSuggestion(words(60), ripe)).toBe("too long");
  });
  test("a text of 60 words or more falls back to the template", () => {
    const long = `${EVAL.tomatoUnripe} ${"Really ".repeat(9)}good.`;
    const out = run(long, "tomato", "unripe");
    expect(out.source).toBe("template");
    expect(out.problem).toBe("too long");
    expect(out.text).toBe(
      "Your tomato is unripe. Good matches: Fried green tomatoes, Green tomato chutney or Quick pickled green tomatoes.",
    );
  });
  test("every bundled stage gets its template", () => {
    for (const produce of ["banana", "apple", "tomato"] as const)
      for (const stage of ["unripe", "turning", "ripe", "overripe"] as const)
        expect(run("", produce, stage).text).toStartWith(
          `Your ${produce} is ${stage}.`,
        );
  });
});
