// Six demo garments, two per category, bundled in /public/demo.
// Tags are chosen so the occasion selector changes the UCS result:
//   Casual -> White T-shirt + Blue Jeans + White Sneakers (cost 0)
//   Dressy -> Navy Blazer + Gray Trousers + Brown Leather Shoes (cost 1: navy vs brown)

import type { Category, Color, GarmentType, Pattern, Style } from "./labels.ts";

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

export const SEED_GARMENTS: SeedGarment[] = [
  {
    id: "seed-white-tee",
    name: "White T-shirt",
    image: "/demo/white-tee.jpg",
    type: "T-shirt",
    category: "Top",
    color: "White",
    pattern: "Solid",
    styles: ["Casual", "Sporty"],
    credit: {
      title: "DIY White T-Shirt Refashion",
      author: "Stacie Stacie Stacie",
      license: "CC BY-SA 2.0",
      licenseUrl: BYSA2,
      source: "https://www.flickr.com/photos/35754040@N04/8052454047",
    },
  },
  {
    id: "seed-navy-blazer",
    name: "Navy Blazer",
    image: "/demo/navy-blazer.jpg",
    type: "Blazer",
    category: "Top",
    color: "Navy",
    pattern: "Solid",
    styles: ["Smart casual", "Dressy"],
    credit: {
      title: "Don Bradman's South Australian team blazer",
      author: "State Library of South Australia",
      license: "CC BY 2.0",
      licenseUrl: BY2,
      source: "https://www.flickr.com/photos/32600408@N06/9463210582",
    },
  },
  {
    id: "seed-blue-jeans",
    name: "Blue Jeans",
    image: "/demo/blue-jeans.jpg",
    type: "Jeans",
    category: "Bottom",
    color: "Blue",
    pattern: "Solid",
    styles: ["Casual", "Smart casual"],
    credit: {
      title: "my ol' jeans",
      author: "aesop",
      license: "CC BY-SA 2.0",
      licenseUrl: BYSA2,
      source: "https://www.flickr.com/photos/99861378@N00/5690411553",
    },
  },
  {
    id: "seed-gray-trousers",
    name: "Gray Trousers",
    image: "/demo/gray-trousers.jpg",
    type: "Trousers",
    category: "Bottom",
    color: "Gray",
    pattern: "Solid",
    styles: ["Smart casual", "Dressy"],
    credit: {
      title: "Pants",
      author: "Menswear Market",
      license: "CC BY 2.0",
      licenseUrl: BY2,
      source: "https://www.flickr.com/photos/85546319@N04/11299668233",
    },
  },
  {
    id: "seed-white-sneakers",
    name: "White Sneakers",
    image: "/demo/white-sneakers.jpg",
    type: "Sneakers",
    category: "Shoes",
    color: "White",
    pattern: "Solid",
    styles: ["Casual", "Sporty"],
    credit: {
      title: "White Sneakers - Coach",
      author: "ajay_suresh",
      license: "CC BY 2.0",
      licenseUrl: BY2,
      source: "https://www.flickr.com/photos/83136374@N05/49688016318",
    },
  },
  {
    id: "seed-brown-leather-shoes",
    name: "Brown Leather Shoes",
    image: "/demo/brown-oxfords.jpg",
    type: "Loafers",
    category: "Shoes",
    color: "Brown",
    pattern: "Solid",
    styles: ["Smart casual", "Dressy"],
    credit: {
      title: "Brown leather shoes",
      author: "rawpixel",
      license: "CC0 1.0",
      licenseUrl: CC0,
      source: "https://www.rawpixel.com/image/6032767/photo-image-public-domain-fashion-free",
    },
  },
];
