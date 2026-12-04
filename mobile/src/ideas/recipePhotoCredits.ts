// Credits for the bundled recipe photos in mobile/assets/recipes/. Keep in step
// with THIRD_PARTY_NOTICES.md, which tests/recipePhotos.test.ts checks.
export type RecipePhotoCredit = {
  author: string;
  licence: string;
  licenceUrl: string;
  sourceUrl: string;
  similarDish: boolean;
};

export const recipePhotoCredits: Record<string, RecipePhotoCredit> = {
  "banana-green-banana-curry": {
    author: "Duhita Ragini Kalita",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Raw_Banana_and_Potato_Curry.jpg",
    similarDish: false,
  },
  "banana-boiled-green-bananas": {
    author: "Cynthia Doresi",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Boiled_bananas_garnished_with_spring_onions_served_for_breakfast.jpg",
    similarDish: false,
  },
  "banana-banana-stir-fry-with-peanuts": {
    author: "Shobha Elizabeth John",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Banana_fry.JPG",
    similarDish: true,
  },
  "banana-banana-and-oat-breakfast-bowl": {
    author: "Ella Olsson",
    licence: "CC BY 2.0",
    licenceUrl: "https://creativecommons.org/licenses/by/2.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Banana_Oatmeal_Breakfast_Bowl_(44302857265).jpg",
    similarDish: false,
  },
  "banana-frozen-banana-bites": {
    author: "Vegan Feast Catering",
    licence: "CC BY 2.0",
    licenceUrl: "https://creativecommons.org/licenses/by/2.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Frozen_Banana_(4851833785).jpg",
    similarDish: false,
  },
  "banana-classic-banana-bread": {
    author: "Shisma",
    licence: "CC BY 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by/4.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Banana_bread_slices.jpg",
    similarDish: false,
  },
  "banana-two-ingredient-banana-pancakes": {
    author: "Heliodex",
    licence: "CC0",
    licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Pancakes_(Vegan)_-_Banana_(Cropped).jpg",
    similarDish: false,
  },
  "banana-banana-smoothie": {
    author: "Maryjeanne.li",
    licence: "CC BY-SA 3.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/3.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Banana_smoothie_with_weetbix.jpeg",
    similarDish: false,
  },
  "apple-green-apple-jelly": {
    author: "Nutrition, Food Safety & Health",
    licence: "CC0",
    licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Stacked_crab_apple_jelly_on_deck.jpg",
    similarDish: true,
  },
  "apple-sour-apple-chutney": {
    author: "GoDakshin",
    licence: "CC BY-SA 2.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/2.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Apple_Pachadi_Gojju_Chutney_(3117296225).jpg",
    similarDish: false,
  },
  "apple-apple-pie": {
    author: "Shisma",
    licence: "CC BY 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by/4.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Apple_pie_24.jpg",
    similarDish: false,
  },
  "apple-baked-apples": {
    author: "Brücke-Osteuropa",
    licence: "CC BY-SA 3.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/3.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Brat%C3%A4pfel_1.JPG",
    similarDish: false,
  },
  "apple-apple-celery-and-walnut-salad": {
    author: "KaMan",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Waldorf_Salad_(Aunt_Caroline%27s_recipe).jpg",
    similarDish: false,
  },
  "apple-homemade-applesauce": {
    author: "Taken",
    licence: "CC0",
    licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Apple-sauce-544676.jpg",
    similarDish: false,
  },
  "apple-apple-crumble": {
    author: "Acabashi",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Blackberry_and_apple_crumble_at_Black_Horse_Inn,_Nuthurst_West_Sussex_England_1.jpg",
    similarDish: true,
  },
  "apple-apple-muffins": {
    author: "Katrin Gilger",
    licence: "CC BY-SA 2.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/2.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Apple_Streusel_Muffins_(4671683666).jpg",
    similarDish: false,
  },
  "tomato-fried-green-tomatoes": {
    author: "ninjapoodles",
    licence: "CC BY 2.0",
    licenceUrl: "https://creativecommons.org/licenses/by/2.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Fried_green_tomatoes.jpg",
    similarDish: false,
  },
  "tomato-quick-pickled-green-tomatoes": {
    author: "Georgian Recipes at Georgia About",
    licence: "CC BY 3.0",
    licenceUrl: "https://creativecommons.org/licenses/by/3.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Marinated_green_tomatoes.jpg",
    similarDish: false,
  },
  "tomato-roasted-tomato-and-pepper-salad": {
    author: "Ryan Snyder",
    licence: "CC BY 2.0",
    licenceUrl: "https://creativecommons.org/licenses/by/2.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Roasted_Bell_Peppers_(3138711870).jpg",
    similarDish: true,
  },
  "tomato-tomato-and-basil-salad": {
    author: "Kolforn",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:-2017-03-08_Tomato,_basil_and_onion_salad,_Trimingham.JPG",
    similarDish: false,
  },
  "tomato-tomato-bruschetta": {
    author: "Missvain",
    licence: "CC BY 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by/4.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Bruschetta_at_The_Bar_at_MacArthur_Place_-_Sarah_Stierch.jpg",
    similarDish: false,
  },
  "tomato-simple-tomato-sauce": {
    author: "Dennis Klein klein2",
    licence: "CC0",
    licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Fresh_Tomato_Sauce_(Unsplash).jpg",
    similarDish: false,
  },
  "tomato-tomato-soup": {
    author: "E4024",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Tomato_soup,_Turkish_style.jpg",
    similarDish: false,
  },
  "apple-apple-slices-with-peanut-butter-dip": {
    author: "Aasiya Khan",
    licence: "Unsplash License",
    licenceUrl: "https://unsplash.com/license",
    sourceUrl: "https://unsplash.com/photos/F-ReDCrjQbo",
    similarDish: false,
  },
  "tomato-green-tomato-chutney": {
    author: "Bonnie Hawkins",
    licence: "Unsplash License",
    licenceUrl: "https://unsplash.com/license",
    sourceUrl: "https://unsplash.com/photos/TqWQIOCQ5No",
    similarDish: true,
  },
};

/** One line for under a photo, e.g. "Photo: Shisma, CC BY 4.0 (similar dish)". */
export function photoCreditLine(c: RecipePhotoCredit): string {
  return `Photo: ${c.author}, ${c.licence}${c.similarDish ? " (similar dish)" : ""}`;
}
