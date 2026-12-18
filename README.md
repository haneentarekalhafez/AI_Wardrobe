# Wardrobe AI

Intro to AI course project. The app has three tabs:

1. **My Wardrobe**: browse by category, then by type. Each category is one row of cards that scrolls sideways (swipe on a phone, arrows on a computer), with the next card peeking in when there are more. Add a photo and the app removes its background and suggests its tags automatically. Tags come from CLIP (`Xenova/clip-vit-base-patch32`, zero-shot image classification) running in the browser.
2. **Outfits**: build a look by swiping one garment row at a time (swipe on a phone; drag with the mouse, scroll sideways with a trackpad or use the arrow keys on a computer; only the chosen piece shows, and the next one slides in), or let Uniform Cost Search suggest up to three looks for an optional occasion, preferred style and weather. **Full outfit** suggests every piece; **Build around an item** keeps one piece the user chose (say, a pair of shoes) in every look and suggests the rest around it.
3. **Virtual Try-On**: for signed-in accounts, a live try-on of one garment through the official FASHN VTON v1.5 Hugging Face Space. **Save try-on** keeps a result under **Saved try-ons** in My Wardrobe.

Signed-out visitors see only a welcome page, where a wardrobe opens and an example outfit made from the project's own garment photos comes together on a card reading "Organize your wardrobe" and "Save outfits · Try on", beside **Sign in** and **Create account**. Each account keeps its wardrobe, saved outfits, saved try-ons, current outfit and preferences in Supabase, so it continues on any device. A new account starts with an empty wardrobe.

## Run locally

```bash
npm ci
npm test        # unit tests
npm run dev     # http://localhost:3000
npm run build   # production build
```

Node 22.6 or newer.

## Set up accounts and try-on

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run each file in [`supabase/migrations/`](supabase/migrations/) in name order: first `20261215120000_wardrobe_accounts.sql`, then `20261217120000_saved_outfit_names.sql`, then `20261218120000_saved_try_ons.sql`. Running them again is safe.
3. **Authentication → URL Configuration**: set **Site URL** to `https://ai-wardrobe-nu.vercel.app` and add the redirect URL `https://ai-wardrobe-nu.vercel.app/**` (and `http://localhost:3000/**` for local work).
4. **Authentication → Sign In / Providers → Email**: Supabase's built-in mail only reaches members of your own Supabase team. For a demo where anyone can sign up, turn **Confirm email** off, or connect your own SMTP server.
5. Set these variables in Vercel → Project → Settings → Environment Variables → Production, then redeploy. For local use, copy `.env.example` to `.env.local`.

| Name | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL. Public. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key (`sb_publishable_…`). Public: the policies below protect the data. |
| `HF_TOKEN` | Server only. Hugging Face token (read scope) whose free GPU time pays for the try-ons. |

Never add a service-role key or the database password: the app does not need either. Without the two Supabase values the site shows only the welcome page, saying that accounts are not available yet.

## Accounts and storage

- `src/lib/store.ts` describes what a wardrobe store does. `db.ts` implements it for this browser and `cloud.ts` for an account.
- **Tables:** `garments`, `saved_looks` and `outfit_state`, each with row level security on `auth.uid() = user_id`.
- **Photos:** the private bucket `garment-photos`, as `<account>/<garment>/<photo>-original` and `-cutout`. An account reaches only its own folder. The original is never overwritten, so it can always be restored.
- Every item, saved outfit and outfit in progress is written straight to the signed-in account. Nothing about the wardrobe is kept in the browser, so whatever is added or edited on one device shows on any other device signed in to the same account.
- **Person photos** stay in the page's memory. They are never written to the browser's storage, Supabase or logs, and are gone after a reload.
- **Try-on results** stay in memory too, unless the user taps **Save try-on**. Then the result image is stored in the same private bucket under `<account>/try-ons/`, and a `saved_try_ons` record (garment id and name, image path, time) is added for the account; row level security and the bucket's rules let only that account read or delete either. **Saved** shows only once both are stored: if the record can't be written the image is removed again, and the result stays on screen to retry. My Wardrobe lists try-ons from these records. Try-ons saved before the table existed (details in the file name) get their record the first time they are listed.
- `npm test` runs the real migration in an in-process Postgres (PGlite) and checks that one account cannot read, change or add to another's data.

## How the AI parts work

### Adding a photo

Choosing a photo starts two independent jobs, each in its own Web Worker:

- **Background removal** (`src/lib/cutout.ts`, `@imgly/background-removal`). The original and the cutout are both saved, so **Keep original background** can be switched at any time, also after a refresh.
- **Tagging** (`src/lib/tagger.ts`, `src/lib/typeRanking.ts`, `src/lib/attributeRanking.ts`). One CLIP pass scores every text prompt against the original photo. Each field (type, color, pattern, weather, style) is then ranked only against its own label list: the softmax over all prompts is renormalized within each list.
  - **One list of types** (`GARMENT_TYPES` in `src/lib/labels.ts`): every garment type with its category and its prompts. Add Item, Edit Item, the My Wardrobe filters and the model's candidate labels all come from it.
  - **Type first, then category:** the types of all categories are compared at once, and the winning type brings its category, so a handbag, scarf or beanie lands in Accessories. A type with several prompts (cardigan, hat/cap/beanie, belt) scores the average of its prompts. **Scarf / Hijab** is one type for scarves, hijabs and headscarves (items saved earlier as Hijab are grouped with it); its prompts name all three and it scores its best-matching one, since a photo shows only one of them. When it leads but is not sure, Accessories is still filled in and Scarf / Hijab is offered first to confirm.
  - **Unsure means ask:** a type is filled in only with at least 50% of the type scores. Otherwise the form leaves it empty and asks the user to confirm one of the three likeliest types; the category is still filled in when its types together reach 80%.
  - **Measured** on 59 labeled photos (bags, backpacks, belts, caps, beanies, scarves, sweaters, cardigans, hoodies, a denim jacket, a blazer, a trench coat, shoes, tops and trousers). Before: every guess was filled in, 15 types and 8 categories wrong. Now: 35 types are filled in with none wrong, 24 are asked about, and the right type is among the three offered in 23 of those; no filled-in category is wrong. On 30 more photos of scarves, hijabs and headscarves (worn, on mannequins, and laid flat), 23 are filled in as Scarf / Hijab and 6 are asked with Accessories set and Scarf / Hijab first; one scarf worn over a cardigan is asked as Cardigan / Scarf / Hijab / Coat.

- **Pattern:** Solid is kept for clothes with no visible pattern, and **Patterned** covers repeated motifs the other labels do not name (polka dots, animal print and the like). Solid is suggested only with at least 40% of the pattern scores and any other pattern with at least 45%; otherwise the form asks the user to choose. Measured on 90 labeled photos (the 59 above plus beanies, puffers, parkas, snow boots, sandals, tank tops, shorts and striped, plaid, polka-dot and leopard-print clothes): the old rule filled in every photo and got 27 wrong, including polka dots called Solid; now 8 are wrong and 27 are left to the user.
  - **Weather** is optional and suggested only on clear evidence. The photo is compared with winter gear (a thick knitted beanie, a padded winter coat, a puffer, insulated snow boots), summer gear (a sleeveless top, shorts, sandals, a light summer dress) and everyday look-alikes (caps, a fedora, ankle and combat boots, a trench coat, sweaters…). Each group scores its best-matching prompt, and Cold or Hot is suggested only with at least 65%. Some types settle it on their own (shorts are for hot weather, a raincoat for rain). A type the user chose wins over the photo, but a type the model only guessed does not outweigh clear evidence in the photo. On the 90 photos nothing was wrongly marked Cold: 23 weathers are suggested, one debatable (a sleeveless polka-dot dress as Hot), and plain sweaters, caps, boots and coats stay unspecified.

Formality is optional and suggested only where the type makes it obvious (an evening dress is formal).

A suggestion only fills fields the user has not edited (`src/lib/formLogic.ts`), so corrections are kept and saved with the item. Changing the category shows that category's full type list and clears a type that does not belong to it. Results for a photo that was replaced are ignored. If a garment is saved before its cutout is ready, the cutout is added later without touching the saved tags. On touch devices the two models take turns and are unloaded afterwards to save memory (`src/lib/modelQueue.ts`).

The models are downloaded on the first upload (about 150 MB for CLIP) and cached by the browser. If the connection drops, the CLIP download continues where it stopped.

### Outfit search (Uniform Cost Search), `src/lib/ucs.ts`

- **State:** an ordered partial outfit. Start `[]`, then top, bottom, shoes; or one-piece, shoes. Outerwear is added last if it was requested. Bags and accessories are chosen for each look after the search (below).
- **Step cost** of adding garment *g*:
  - **+2** if an occasion is selected and *g* does not suit it (see below);
  - **+1** if a preferred style is selected and *g* does not have that tag;
  - **weather**, read from *g*'s own saved tags when a weather is selected: **+0** if they include it, **+0.5** if they only name the next weather on the scale Hot – Mild – Cold (a Mild cap in Hot weather), **+1** otherwise (a winter-only beanie in Hot weather). An unspecified weather is unknown and costs nothing. This holds for every category; shoes and boots answer to weather only through an explicit tag such as Rainy on rain boots, and boots are not assumed to be for cold weather;
  - **+1** for each earlier piece whose color differs from *g*'s color when neither color is neutral (black, white, gray and beige are neutral). Each pair is scored once.
- **Suits an occasion:** Work and Dinner expect Smart casual or Formal, and Formal event expects Formal. If *g* has a formality, that decides for these three. Otherwise *g* needs at least one style tag from the table.
- **Frontier:** binary min-heap ordered by (cumulative cost, insertion order). Garments are expanded in id order, so equal costs always resolve the same way.
- **Goal test on removal:** complete outfits leave the queue in order of total cost, and the first is optimal. A complete outfit becomes a new look only if its main garments (top and bottom, or one-piece) differ from every earlier look's (`mainKey`): changing only the shoes or the coat, or only the accessory, is not a new outfit. Such near-repeats are kept aside and fill the remaining looks only when the wardrobe has fewer than three different main combinations. The search stops at three looks or an empty queue.
- **Regenerate** (same preferences) runs the same search again with the outfits already shown (`shown`, their main garments) moved to the back, so it brings outfits not seen yet, cheapest first, even when a newly chosen accessory changed the ranking. Once every combination was shown, the cheapest come back first. A fixed item stays in all of them.
- **Build around an item:** the fixed piece is the same in every look, so it is left out when comparing looks: around a top the bottoms differ, around shoes the top and bottom differ, and around a one-piece the shoes or coat differ.
- **Coat, bag and accessories, for each look:** each place that is turned on is filled for every look (`fillPlaces`): the coat, then the bag, then each accessory type. Every candidate is scored with the same step cost against that whole look: its clothes, its coat, the pieces the user chose and those already picked for it. The cheapest is worn; at equal cost one tagged for the selected weather comes before an untagged one. A weak match ranks lower but is never hidden. Weather does not count for bags, belts and jewelry. One exception: a hat or scarf only for the opposite weather (a winter beanie in Hot) is not worn automatically, but can be chosen. Among equally good pieces, a look prefers one an earlier look did not get, and **Regenerate** moves on to the next; a worse fit is never chosen for variety, so the same piece can appear twice. **Hats and jewelry** also take turns when they are only similarly good: as right for the occasion and (for hats) the weather, and at most one color or style mismatch (`SIMILAR`, 1) behind the best. Regenerate puts the one each look just had after its alternatives. The search itself also includes the coat, so a look's cost counts it; `fillPlaces` then only picks among the coats that cost the same.
- **Build around an item:** the chosen piece is the only candidate for its place in the search (`fixed` in `SearchOptions`), so every look found contains it and the frontier fills the other places around it, cheapest first; its own cost still counts. A fixed top or bottom sets Top + bottom, a fixed one-piece sets One-piece, and a fixed coat adds Outerwear. A fixed bag or accessory is kept like a swiped one (below). The piece stays through switching looks, Regenerate and new preferences until the user replaces or clears it; **Save outfit** stores exactly what is shown.
- **+ Outerwear, + Bag and + Accessory:** **+ Outerwear** and **+ Bag** turn their slot on and off. **+ Accessory** lists the accessory types in the wardrobe (Scarf / Hijab, Hat, Belt, Jewelry); each type added gets its own row beside the outfit and its own chip to remove it, so a look can have a scarf and a belt. Each slot stays on or off (through switching looks and Regenerate) until changed. When on, it is automatic: it shows the best piece for each look, as above. Turning it off and on again makes it automatic again. Swiping to a specific piece keeps it in every look, through switching, Regenerate and new preferences, even if it is a weak match, until it is swiped away or the slot is turned off. A coat, bag or accessory that came with an opened saved outfit is shown as saved, and becomes automatic again on the next Suggest looks or Regenerate unless it was swiped. When there is none to wear, the empty place offers **+ Add item** and **Choose one**, which shows every piece of that type to swipe through. **Save outfit** stores every piece shown, each accessory under its type (`Extra:Scarf`, `Extra:Belt` in `pieces`), and opening the outfit brings them all back. (Outfits saved with a single accessory open with it in its type's row.) A chosen coat is the only coat the search uses (`coat`). A chosen bag or accessory is not searched; instead each clothing piece that clashes with it in color costs **+0.5** (`ACCESSORY_CLASH`), half the cost of a clash between clothes, so the search ranks the other pieces around it.

| Occasion | Matching styles |
| --- | --- |
| Everyday, University | Casual, Smart casual, Streetwear, Minimalist, Preppy |
| Work | Smart casual, Workwear, Dressy, Classic |
| Dinner | Smart casual, Dressy, Elegant |
| Formal event | Dressy, Elegant |
| Workout | Sporty |

The choices are preferences, not filters: the closest available looks are always returned, with their compromises. Each garment row is swiped and holds every piece of its category or accessory type: the pieces next to the shown one are the best swaps, ranked by the total cost of the look with that one piece replaced; a bag or accessory row lists its pieces by the same cost (`rankOptional`), so a weak match can still be chosen. A row's own choice is left out of its ranking, so swiping never reshuffles the row. The app shows only the outfit and one sentence. To see every state, cost and queue size, run `npm run ucs-demo -- --occasion Work`, or read [docs/ucs-demo.md](docs/ucs-demo.md).

### Live try-on

`POST /api/try-on` (`src/app/api/try-on/route.ts`):

1. Verifies the Supabase session with the Auth server. No session, no try-on.
2. Checks the photos (under 3 MB combined) and the limit.
3. Uploads both photos to `fashn-ai/fashn-vton-1.5`, claims one generation, and calls `/try_on` with the garment's category (`tops`, `bottoms` or `one-pieces`) and photo type `flat-lay` (garment-only: the app sends the garment's own photo of the item alone).
4. Returns the image itself. Nothing is stored or logged, and failed calls are not retried.

The limit is 5 generations per account and 15 for the whole site in 24 hours. It lives in the database function `claim_try_on`, and accounts can neither read nor reset the counts. An unreachable Space does not use one up.

The model applies one garment at a time. Outerwear is not offered, because it has not been verified with a real generation.

## Demo script (about 3 minutes)

1. Open the site: the welcome page. **Create account**. The wardrobe starts empty.
2. **+ Add Item** → choose a photo. Background removal and tags start by themselves. Try **Keep original background**, then save.
3. Add a few more items, then sign in with the same account in a second browser to see the same clothes.
4. **Outfits**: add **+ Outerwear** and **+ Bag**, and swipe the trousers. Only that piece changes. Swipe to another bag: it stays in every look. **+ Accessory → Scarf / Hijab**, then **+ Accessory → Belt**: both are worn together, each in its own row.
5. **Occasion: Work → Suggest looks**, browse **Look 1 of 3** (each look brings its own bag and accessory), press **Regenerate** for three different outfits, then **Save outfit**. It appears under **Saved outfits** in My Wardrobe, where it can be opened, renamed or deleted.
6. **Build around an item** → filter to **Shoes** → pick a pair. It shows with **Replace** and **Clear**. **Suggest looks**, browse the three looks and **Regenerate**: the shoes stay while the rest changes.
7. Show the search behind it: `npm run ucs-demo -- --occasion Work`.
8. **Style Me** → upload a front-facing photo → **Generate try-on** → switch between **Try-on** and **Original** → **Save try-on**. It appears under **Saved try-ons** in My Wardrobe, where it can be opened or deleted, also from another device.

## Software notices

Models, services and libraries are listed in [NOTICES.md](NOTICES.md) and on the site's `/notices` page.
