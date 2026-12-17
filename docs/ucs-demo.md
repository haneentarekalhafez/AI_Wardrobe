# Course demo: how Uniform Cost Search picks a look

The app shows only the outfit and one sentence about it. This is what happens underneath. Run it yourself for any preferences:

```bash
npm run ucs-demo -- --occasion Work
npm run ucs-demo -- --occasion Dinner --weather Mild --one-piece --outerwear
```

## Reading the trace

- A **state** is a partial outfit: top, then bottom, then shoes (or one-piece, then shoes), and a layer last if one was asked for.
- **Cost** is g(n), the total so far: +2 for a piece that does not suit the occasion, +1 for missing the preferred style, +1 for the wrong weather, +1 for each clash of two different non-neutral colors.
- The priority queue always gives back the cheapest state. Equal costs leave in the order they were added.
- The goal test happens when a state **leaves** the queue, so the first complete outfit is optimal. The search continues until it has three.

## Output for Occasion: Work (sample wardrobe in `scripts/demo-wardrobe.ts`)

```text
Step  Cost  Queue  State removed from the queue
   1     0      0  (empty)
   2     0      2  Beige Linen Shirt
   3     0      3  Beige Linen Shirt + Gray Trousers
   4     0      4  Beige Linen Shirt + Gray Trousers + Brown Oxford Shoes   <- look 1
   5     2      3  Blue T-shirt
   6     2      4  White T-shirt
   7     2      5  Beige Linen Shirt + Blue Jeans
   8     2      6  Beige Linen Shirt + Gray Trousers + White Sneakers   <- look 2
   9     2      5  Blue T-shirt + Gray Trousers
  10     2      6  White T-shirt + Gray Trousers
  11     2      7  White T-shirt + Gray Trousers + Brown Oxford Shoes   <- look 3

11 states removed, 18 created.

Look 1, total cost 0: This look suits work and has colors that work together.
  Beige Linen Shirt: suits Work, +0.
  Gray Trousers: suits Work, +0.
    Beige Linen Shirt with Gray Trousers: Beige and Gray are neutral, +0.
  Brown Oxford Shoes: suits Work, +0.
    Beige Linen Shirt with Brown Oxford Shoes: Beige is neutral, +0.
    Gray Trousers with Brown Oxford Shoes: Gray is neutral, +0.

Look 2, total cost 2: This look has colors that work together, though White Sneakers may not suit work.
  Beige Linen Shirt: suits Work, +0.
  Gray Trousers: suits Work, +0.
    Beige Linen Shirt with Gray Trousers: Beige and Gray are neutral, +0.
  White Sneakers: does not suit Work, +2.
    Beige Linen Shirt with White Sneakers: Beige and White are neutral, +0.
    Gray Trousers with White Sneakers: Gray and White are neutral, +0.

Look 3, total cost 2: This look has colors that work together, though White T-shirt may not suit work.
  White T-shirt: does not suit Work, +2.
  Gray Trousers: suits Work, +0.
    White T-shirt with Gray Trousers: White and Gray are neutral, +0.
  Brown Oxford Shoes: suits Work, +0.
    White T-shirt with Brown Oxford Shoes: White is neutral, +0.
    Gray Trousers with Brown Oxford Shoes: Gray is neutral, +0.
```
