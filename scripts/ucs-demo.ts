// Course demo: shows how Uniform Cost Search reaches its looks for a sample wardrobe (scripts/demo-wardrobe.ts).
//
//   npm run ucs-demo -- --occasion "Dinner" --style "Elegant" --weather "Mild" --one-piece --outerwear

import { parseArgs } from "node:util";
import type { Occasion, Style, Weather } from "../src/lib/labels.ts";
import { DEMO_WARDROBE } from "./demo-wardrobe.ts";
import { explain, summarize, uniformCostSearch, type SearchOptions } from "../src/lib/ucs.ts";

const { values } = parseArgs({
  options: {
    occasion: { type: "string" },
    style: { type: "string" },
    weather: { type: "string" },
    "one-piece": { type: "boolean" },
    outerwear: { type: "boolean" },
  },
});
const options: SearchOptions = {
  occasion: (values.occasion as Occasion) ?? null,
  style: (values.style as Style) ?? null,
  weather: (values.weather as Weather) ?? null,
  outfitType: values["one-piece"] ? "one-piece" : "separates",
  outerwear: !!values.outerwear,
};

const result = uniformCostSearch(DEMO_WARDROBE, options);
if (!result.ok) {
  console.log(`Missing: ${result.missing.join(", ")}`);
} else {
  console.log("Step  Cost  Queue  State removed from the queue");
  for (const t of result.trace) {
    const state = t.pieces.join(" + ") || "(empty)";
    console.log(`${String(t.order).padStart(4)}  ${String(t.cost).padStart(4)}  ${String(t.frontierSize).padStart(5)}  ${state}${t.look ? `   <- look ${t.look}` : ""}`);
  }
  console.log(`\n${result.trace.length} states removed, ${result.generated} created.`);
  result.looks.forEach((look, i) => {
    console.log(`\nLook ${i + 1}, total cost ${look.totalCost}: ${summarize(look, options)}`);
    for (const line of explain(look, options)) console.log(`  ${line}`);
  });
}
