# Wardrobe AI

Intro to AI course project. The app has three tabs:

1. **My Wardrobe**: add a photo and the app removes its background and suggests its tags automatically. Tags come from CLIP (`Xenova/clip-vit-base-patch32`, zero-shot image classification) running in the browser.
2. **Suggest an Outfit**: Uniform Cost Search finds the lowest-cost outfit for an optional occasion and preferred style.
3. **Virtual Try-On**: an instructor-only live try-on of one garment through the official FASHN VTON v1.5 Hugging Face Space.

There is no login, no database server and no Python server. The wardrobe lives in the browser's IndexedDB.

## Run locally

```bash
npm ci
npm test        # unit tests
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

### Adding a photo

Choosing a photo starts two independent jobs, each in its own Web Worker:

- **Background removal** (`src/lib/cutout.ts`, `@imgly/background-removal`). The original and the cutout are both saved, so **Keep original background** can be switched at any time, also after a refresh.
- **Tagging** (`src/lib/tagger.ts`). One CLIP pass scores every text prompt against the original photo. Each field (type, color, pattern, style) is then ranked only against its own label list: the softmax over all prompts is renormalized within each list. The category follows from the type.

A suggestion only fills fields the user has not edited (`src/lib/formLogic.ts`), and results for a photo that was replaced are ignored. If a garment is saved before its cutout is ready, the cutout is added later without touching the saved tags. On touch devices the two models take turns and are unloaded afterwards to save memory (`src/lib/modelQueue.ts`).

The models are downloaded on the first upload (about 150 MB for CLIP) and cached by the browser.

### Outfit search (Uniform Cost Search), `src/lib/ucs.ts`

- **State:** an ordered partial outfit. Start `[]`, then top, bottom, shoes; or one-piece, shoes. Outerwear is added last if it was requested. Accessories are not part of the search.
- **Step cost** of adding garment *g*:
  - **+2** if an occasion is selected and *g* has no style tag in that occasion's group;
  - **+1** if a preferred style is selected and *g* does not have that tag;
  - **+1** for each earlier piece whose color differs from *g*'s color when neither color is neutral (black, white, gray and beige are neutral). Each pair is scored once.
- **Frontier:** binary min-heap ordered by (cumulative cost, insertion order). Garments are expanded in id order, so equal costs always resolve the same way.
- **Goal test on removal:** the search stops when the first complete outfit is popped. Step costs are never negative, so that outfit is optimal.

| Occasion | Matching styles |
| --- | --- |
| Everyday, University | Casual, Smart casual, Streetwear, Minimalist |
| Work | Smart casual, Workwear, Dressy |
| Dinner | Smart casual, Dressy, Elegant |
| Formal event | Dressy, Elegant |
| Workout | Sporty |

Both choices are preferences, not filters: the best available outfit is always returned, with its compromises. **How this outfit was chosen** lists every popped state with its cumulative cost *g(n)*.

### Live try-on

`POST /api/try-on` (`src/app/api/try-on/route.ts`) checks `TRY_ON_DEMO_CODE` first, so a wrong code never reaches the provider. It then uploads the two compressed photos (under 3 MB combined) to `fashn-ai/fashn-vton-1.5` and calls `/try_on` with the garment's category (`tops`, `bottoms` or `one-pieces`) and photo type (`flat-lay` or `model`). The model applies one garment at a time. Photos and results are never stored or logged, and failed calls are not retried.

## Demo script (about 3 minutes)

1. Open the site. Ten demo garments appear.
2. **+ Add Item** → choose a photo. Background removal and tags start by themselves. Try **Keep original background**, adjust a tag, save, refresh.
3. **Suggest an Outfit → Work**: linen shirt + gray trousers + Oxford shoes, cost 0. Open **How this outfit was chosen** and walk through the states.
4. **Workout** → T-shirt + trousers + sneakers, cost 2, because the trousers are not tagged Sporty. Edit **Gray Trousers**, add **Sporty**, suggest again: the cost drops to 0.
5. **Dinner** with **Dress or one-piece** and **Add outerwear** → dress, shoes and trench coat, cost 1 (red with brown).
6. **Style Me** → the try-on tab opens with that outfit's garment selected.
7. (Instructor) Add a front-facing photo, enter the access code, **Generate try-on**.

## Credits

Demo garment photos are listed in [CREDITS.md](CREDITS.md) and under **About and photo credits** in the app.
