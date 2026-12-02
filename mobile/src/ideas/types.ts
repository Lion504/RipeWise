import type { Produce, Ripeness } from "../types";

/** One suggestion for what to make with a fruit at a ripeness stage. */
export type Idea = {
  id: string;
  produce: Produce;
  stage: Ripeness;
  name: string;
  time: string;
  serves: string;
  why: string;
  ingredients: string[];
  steps: string[];
};
