# Wardrobe AI

Intro to AI course project: a single-page wardrobe that

1. **tags garment photos automatically** with CLIP (`Xenova/clip-vit-base-patch32`, zero-shot image classification, q8, running in the browser through `@huggingface/transformers`),
2. **builds an outfit with Uniform Cost Search** over partial outfits, and
3. offers an **instructor-only live try-on** of the selected top through the official FASHN VTON v1.5 Hugging Face Space.

There is no login, no database server and no Python server. The wardrobe lives in the browser's IndexedDB.

## Run locally

```bash
npm ci
npm test        # UCS unit tests
npm run dev     # http://localhost:3000
npm run build   # production build
```

Node 22.6 or newer.

## Environment variables (server only)

Copy `.env.example` to `.env.local` for local use, or set them in Vercel → Project → Settings → Environment Variables.

| Name | Purpose |
| --- | --- |
| `TRY_ON_DEMO_CODE` | Code the instructor types to unlock live try-on. Checked before any provider call. |
| `HF_TOKEN` | Hugging Face access token (read scope). Its ZeroGPU quota is used for FASHN VTON. |

The app works fully without them. Only the live try-on needs them.

## How the AI parts work

### Automatic tagging (CLIP)

The model downloads only when the user first clicks **Suggest tags**, and is reused for later uploads. The original upload is classified (never the background-removed version). One CLIP pass scores 32 text prompts. Each field (type, color, pattern, style) is then ranked **only against its own label list**: the softmax over all prompts is renormalized within each list, which equals a softmax over that list alone. The top label of each list fills the form. The category follows from the type (T-shirt, shirt, blouse, sweater, blazer → Top; jeans, trousers, shorts, skirt → Bottom; sneakers, loafers, boots, heels → Shoes). The user edits or accepts the values, and only what they save is stored.

### Outfit search (Uniform Cost Search), `src/lib/ucs.ts`

- **State:** an ordered partial outfit. Start `[]`, then add a top, then a bottom, then shoes.
- **Step cost** of adding garment *g*:
  - +2 if *g* has no style tag equal to the selected occasion;
  - +1 for each earlier piece whose color differs from *g*'s color when neither color is neutral (black, white, gray and beige are neutral). Each pair is scored once, when its second garment is added.
- **Frontier:** binary min-heap ordered by (cumulative cost, insertion order). Garments are expanded in id order, so equal costs always resolve the same way.
- **Goal test on removal:** the search stops when the first complete outfit is popped, so the result is optimal.
- The **Search steps** panel lists every popped state with its cumulative cost *g(n)*.

Seeded examples: **Casual** → White T-shirt + Blue Jeans + White Sneakers (cost 0). **Dressy** → Navy Blazer + Gray Trousers + Brown Leather Shoes (cost 1, navy vs brown).

### Live try-on

`POST /api/try-on` (`src/app/api/try-on/route.ts`) checks `TRY_ON_DEMO_CODE` first, so a wrong code never reaches the provider. It then uploads the two compressed photos (under 3 MB combined) to `fashn-ai/fashn-vton-1.5` and calls `/try_on` with `category = "tops"` and the chosen garment photo type (`flat-lay` or `model`). The generated image goes back to the browser. Photos and results are never stored or logged, and failed calls are not retried.

## Demo script (about 3 minutes)

1. Open the site. The six demo garments appear.
2. **Style me → Casual**: tee + jeans + sneakers, cost 0. Open **Search steps** and walk through the popped states.
3. Switch to **Dressy** → blazer + trousers + leather shoes, cost 1. Point at the "Navy and Brown … +1" line.
4. **Controlled example**: choose **Sporty** → cost 2 (jeans are not sporty). Edit **Gray Trousers**, add the **Sporty** tag, save, press Style me again → the trousers replace the jeans and the cost drops to 0.
5. **Add clothing** → choose a photo → **Suggest tags** (first click downloads the model) → adjust the tags → Save. Refresh: the item is still there.
6. Filter **Shoes** and delete both pairs → Style me → "Your wardrobe has no shoes". Use **Reset demo wardrobe** in the footer to restore them.
7. (Instructor) **Try on this top** → upload a front-facing photo → enter the code → Generate.

## Credits

Demo garment photos are listed in [CREDITS.md](CREDITS.md) and in the site footer.
