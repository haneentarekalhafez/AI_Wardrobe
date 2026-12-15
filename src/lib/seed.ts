// Demo garments bundled in /public/demo, added once on a first visit. Each has its
// original photo and a cutout made with the app's own background removal.
// Wardrobes saved earlier are never replaced by these.

import { TYPE_TO_CATEGORY, type Category, type Color, type GarmentType, type Pattern, type Style } from "./labels.ts";

export interface Credit {
  title: string;
  author: string;
  license: string;
  licenseUrl: string;
  source: string;
}

export interface SeedGarment {
  id: string;
  name: string;
  image: string;
  cutout: string;
  type: GarmentType;
  category: Category;
  color: Color;
  pattern: Pattern;
  styles: Style[];
  credit: Credit;
}

const BY2 = "https://creativecommons.org/licenses/by/2.0/";
const BYSA2 = "https://creativecommons.org/licenses/by-sa/2.0/";
const CC0 = "https://creativecommons.org/publicdomain/zero/1.0/";

const seed = (
  file: string,
  name: string,
  type: GarmentType,
  color: Color,
  styles: Style[],
  credit: Credit,
): SeedGarment => ({
  id: `seed-${file}`,
  name,
  image: `/demo/${file}.jpg`,
  cutout: `/demo/cutouts/${file}.webp`,
  type,
  category: TYPE_TO_CATEGORY[type],
  color,
  pattern: "Solid",
  styles,
  credit,
});

export const SEED_GARMENTS: SeedGarment[] = [
  seed("white-tee", "White T-shirt", "T-shirt", "White", ["Casual", "Sporty", "Minimalist"], {
    title: "DIY White T-Shirt Refashion",
    author: "Stacie Stacie Stacie",
    license: "CC BY-SA 2.0",
    licenseUrl: BYSA2,
    source: "https://www.flickr.com/photos/35754040@N04/8052454047",
  }),
  seed("blue-tee", "Blue T-shirt", "T-shirt", "Blue", ["Casual", "Streetwear"], {
    title: "New Blank Front - Blue Jean",
    author: "ir0cko",
    license: "CC BY 2.0",
    licenseUrl: BY2,
    source: "https://www.flickr.com/photos/68525400@N00/3474684148",
  }),
  seed("linen-shirt", "Beige Linen Shirt", "Button-down shirt", "Beige", ["Smart casual", "Minimalist", "Workwear", "Elegant"], {
    title: "Linen Shirt in Oyster",
    author: "kellyhogaboom",
    license: "CC BY-SA 2.0",
    licenseUrl: BYSA2,
    source: "https://www.flickr.com/photos/11597293@N00/48145980407",
  }),
  seed("navy-blazer", "Navy Blazer", "Blazer", "Navy", ["Smart casual", "Dressy", "Workwear"], {
    title: "Don Bradman's South Australian team blazer",
    author: "State Library of South Australia",
    license: "CC BY 2.0",
    licenseUrl: BY2,
    source: "https://www.flickr.com/photos/32600408@N06/9463210582",
  }),
  seed("trench-coat", "Beige Trench Coat", "Trench coat", "Beige", ["Smart casual", "Workwear", "Elegant"], {
    title: "Burberry Trench",
    author: "GuySie",
    license: "CC BY-SA 2.0",
    licenseUrl: BYSA2,
    source: "https://www.flickr.com/photos/76491533@N00/8745876380",
  }),
  seed("straight-jeans", "Blue Jeans", "Jeans", "Blue", ["Casual", "Streetwear"], {
    title: "Levi's 501 Raw's: 22 Months later",
    author: "carianoff",
    license: "CC BY-SA 2.0",
    licenseUrl: BYSA2,
    source: "https://www.flickr.com/photos/20957859@N07/4909034216",
  }),
  seed("gray-trousers", "Gray Trousers", "Trousers", "Gray", ["Smart casual", "Dressy", "Workwear"], {
    title: "Pants",
    author: "Menswear Market",
    license: "CC BY 2.0",
    licenseUrl: BY2,
    source: "https://www.flickr.com/photos/85546319@N04/11299668233",
  }),
  seed("red-dress", "Red Long Dress", "Evening dress", "Red", ["Dressy", "Elegant"], {
    title: "Dressing gown",
    author: "The Metropolitan Museum of Art",
    license: "CC0 1.0",
    licenseUrl: CC0,
    source: "https://www.rawpixel.com/image/12850741/dressing-gown",
  }),
  seed("white-sneakers", "White Sneakers", "Sneakers", "White", ["Casual", "Sporty", "Streetwear"], {
    title: "White Sneakers - Coach",
    author: "ajay_suresh",
    license: "CC BY 2.0",
    licenseUrl: BY2,
    source: "https://www.flickr.com/photos/83136374@N05/49688016318",
  }),
  seed("oxford-shoes", "Brown Oxford Shoes", "Oxford shoes", "Brown", ["Smart casual", "Dressy", "Elegant"], {
    title: "Calzoleria Toscana Brown",
    author: "Menswear Market",
    license: "CC BY 2.0",
    licenseUrl: BY2,
    source: "https://www.flickr.com/photos/85546319@N04/11402236633",
  }),
];

/**
 * Cutouts for the demo garments that the first version of the app saved, by id.
 * Those photos have no cutout of their own; everything else about them is kept.
 * `photoBytes` is the size of the photo it belongs to, so an item whose photo the
 * user replaced is left alone.
 */
export const LEGACY_CUTOUTS: Record<string, { cutout: string; photoBytes: number }> = {
  "seed-white-tee": { cutout: "/demo/cutouts/white-tee.webp", photoBytes: 132845 },
  "seed-navy-blazer": { cutout: "/demo/cutouts/navy-blazer.webp", photoBytes: 70424 },
  "seed-blue-jeans": { cutout: "/demo/cutouts/legacy-blue-jeans.webp", photoBytes: 202339 },
  "seed-gray-trousers": { cutout: "/demo/cutouts/gray-trousers.webp", photoBytes: 71635 },
  "seed-white-sneakers": { cutout: "/demo/cutouts/white-sneakers.webp", photoBytes: 43398 },
  "seed-brown-leather-shoes": { cutout: "/demo/cutouts/legacy-brown-shoes.webp", photoBytes: 79153 },
};

/** Everything that must be credited, including photos only older wardrobes still use. */
export const PHOTO_CREDITS: Array<{ name: string; credit: Credit }> = [
  ...SEED_GARMENTS.map(({ name, credit }) => ({ name, credit })),
  {
    name: "Folded jeans (earlier demo set)",
    credit: {
      title: "my ol' jeans",
      author: "aesop",
      license: "CC BY-SA 2.0",
      licenseUrl: BYSA2,
      source: "https://www.flickr.com/photos/99861378@N00/5690411553",
    },
  },
  {
    name: "Brown leather shoes (earlier demo set)",
    credit: {
      title: "Brown leather shoes",
      author: "rawpixel",
      license: "CC0 1.0",
      licenseUrl: CC0,
      source: "https://www.rawpixel.com/image/6032767/photo-image-public-domain-fashion-free",
    },
  },
];
