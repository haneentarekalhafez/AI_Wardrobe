// A small sample wardrobe for the course demo of the outfit search. Text only: no photos.

import type { SearchGarment } from "../src/lib/ucs.ts";

const g = (id: string, name: string, category: SearchGarment["category"], color: SearchGarment["color"], styles: SearchGarment["styles"], extra: Partial<SearchGarment> = {}): SearchGarment => ({
  id,
  name,
  category,
  color,
  styles,
  ...extra,
});

export const DEMO_WARDROBE: SearchGarment[] = [
  g("white-tee", "White T-shirt", "Top", "White", ["Casual", "Sporty", "Minimalist"], { weather: ["Hot", "Mild"] }),
  g("blue-tee", "Blue T-shirt", "Top", "Blue", ["Casual", "Streetwear"], { weather: ["Hot", "Mild"] }),
  g("linen-shirt", "Beige Linen Shirt", "Top", "Beige", ["Smart casual", "Minimalist", "Workwear", "Elegant"], { weather: ["Hot", "Mild"] }),
  g("navy-blazer", "Navy Blazer", "Outerwear", "Navy", ["Smart casual", "Workwear", "Classic", "Preppy"], { weather: ["Mild"], formality: "Smart casual" }),
  g("trench-coat", "Beige Trench Coat", "Outerwear", "Beige", ["Smart casual", "Workwear", "Elegant", "Classic"], { weather: ["Mild", "Rainy"] }),
  g("straight-jeans", "Blue Jeans", "Bottom", "Blue", ["Casual", "Streetwear"], { weather: ["Mild", "Cold"] }),
  g("gray-trousers", "Gray Trousers", "Bottom", "Gray", ["Smart casual", "Dressy", "Workwear"]),
  g("red-dress", "Red Long Dress", "One-piece", "Red", ["Dressy", "Elegant"], { weather: ["Mild", "Cold"], formality: "Formal" }),
  g("white-sneakers", "White Sneakers", "Shoes", "White", ["Casual", "Sporty", "Streetwear"], { weather: ["Hot", "Mild"] }),
  g("oxford-shoes", "Brown Oxford Shoes", "Shoes", "Brown", ["Smart casual", "Dressy", "Elegant"], { weather: ["Mild", "Cold"], formality: "Formal" }),
];
