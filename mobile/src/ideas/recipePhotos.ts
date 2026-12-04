// Bundled recipe photos, matched by recipe id. Credits are in recipePhotoCredits.ts.
import type { ImageSourcePropType } from "react-native";
import {
  recipePhotoCredits,
  type RecipePhotoCredit,
} from "./recipePhotoCredits";

const PHOTOS: Record<string, ImageSourcePropType> = {
  "banana-green-banana-curry": require("../../assets/recipes/banana-green-banana-curry.jpg"),
  "banana-boiled-green-bananas": require("../../assets/recipes/banana-boiled-green-bananas.jpg"),
  "banana-banana-stir-fry-with-peanuts": require("../../assets/recipes/banana-banana-stir-fry-with-peanuts.jpg"),
  "banana-banana-and-oat-breakfast-bowl": require("../../assets/recipes/banana-banana-and-oat-breakfast-bowl.jpg"),
  "banana-frozen-banana-bites": require("../../assets/recipes/banana-frozen-banana-bites.jpg"),
  "banana-classic-banana-bread": require("../../assets/recipes/banana-classic-banana-bread.jpg"),
  "banana-two-ingredient-banana-pancakes": require("../../assets/recipes/banana-two-ingredient-banana-pancakes.jpg"),
  "banana-banana-smoothie": require("../../assets/recipes/banana-banana-smoothie.jpg"),
  "apple-green-apple-jelly": require("../../assets/recipes/apple-green-apple-jelly.jpg"),
  "apple-sour-apple-chutney": require("../../assets/recipes/apple-sour-apple-chutney.jpg"),
  "apple-apple-pie": require("../../assets/recipes/apple-apple-pie.jpg"),
  "apple-baked-apples": require("../../assets/recipes/apple-baked-apples.jpg"),
  "apple-apple-celery-and-walnut-salad": require("../../assets/recipes/apple-apple-celery-and-walnut-salad.jpg"),
  "apple-homemade-applesauce": require("../../assets/recipes/apple-homemade-applesauce.jpg"),
  "apple-apple-crumble": require("../../assets/recipes/apple-apple-crumble.jpg"),
  "apple-apple-muffins": require("../../assets/recipes/apple-apple-muffins.jpg"),
  "tomato-fried-green-tomatoes": require("../../assets/recipes/tomato-fried-green-tomatoes.jpg"),
  "tomato-quick-pickled-green-tomatoes": require("../../assets/recipes/tomato-quick-pickled-green-tomatoes.jpg"),
  "tomato-roasted-tomato-and-pepper-salad": require("../../assets/recipes/tomato-roasted-tomato-and-pepper-salad.jpg"),
  "tomato-tomato-and-basil-salad": require("../../assets/recipes/tomato-tomato-and-basil-salad.jpg"),
  "tomato-tomato-bruschetta": require("../../assets/recipes/tomato-tomato-bruschetta.jpg"),
  "tomato-simple-tomato-sauce": require("../../assets/recipes/tomato-simple-tomato-sauce.jpg"),
  "tomato-tomato-soup": require("../../assets/recipes/tomato-tomato-soup.jpg"),
  "apple-apple-slices-with-peanut-butter-dip": require("../../assets/recipes/apple-apple-slices-with-peanut-butter-dip.jpg"),
  "tomato-green-tomato-chutney": require("../../assets/recipes/tomato-green-tomato-chutney.jpg"),
};

/** The photo and credit for a recipe id, or null when it has no photo. */
export function recipePhoto(
  id: string,
): { image: ImageSourcePropType; credit: RecipePhotoCredit } | null {
  const image = PHOTOS[id];
  const credit = recipePhotoCredits[id];
  return image && credit ? { image, credit } : null;
}
