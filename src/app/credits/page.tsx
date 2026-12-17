import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Credits | Wardrobe AI" };

const BY = { license: "CC BY 2.0", url: "https://creativecommons.org/licenses/by/2.0/" };
const CC0 = { license: "CC0 1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/" };
const BYSA = { license: "CC BY-SA 2.0", url: "https://creativecommons.org/licenses/by-sa/2.0/" };

// Photos in the welcome page's example looks. Each was resized and had its background removed;
// the CC BY-SA ones are shared under the same license.
const PHOTOS = [
  { name: "Navy blazer", title: "Don Bradman's South Australian team blazer", author: "State Library of South Australia", source: "https://www.flickr.com/photos/32600408@N06/9463210582", ...BY },
  { name: "White T-shirt", title: "DIY White T-Shirt Refashion", author: "Stacie Stacie Stacie", source: "https://www.flickr.com/photos/35754040@N04/8052454047", ...BYSA },
  { name: "Blue jeans", title: "Levi's 501 Raw's: 22 Months later", author: "carianoff", source: "https://www.flickr.com/photos/20957859@N07/4909034216", ...BYSA },
  { name: "White sneakers", title: "White Sneakers - Coach", author: "ajay_suresh", source: "https://www.flickr.com/photos/83136374@N05/49688016318", ...BY },
  { name: "Linen shirt", title: "Linen Shirt in Oyster", author: "kellyhogaboom", source: "https://www.flickr.com/photos/11597293@N00/48145980407", ...BYSA },
  { name: "Trench coat", title: "Burberry Trench", author: "GuySie", source: "https://www.flickr.com/photos/76491533@N00/8745876380", ...BYSA },
  { name: "Gray trousers", title: "Pants", author: "Menswear Market", source: "https://www.flickr.com/photos/85546319@N04/11299668233", ...BY },
  { name: "Brown oxfords", title: "Calzoleria Toscana Brown", author: "Menswear Market", source: "https://www.flickr.com/photos/85546319@N04/11402236633", ...BY },
  { name: "Red dress", title: "Dressing gown", author: "The Metropolitan Museum of Art", source: "https://www.rawpixel.com/image/12850741/dressing-gown", ...CC0 },
  { name: "Leather handbag", title: "Stylish Brown Leather Handbag Isolated On White Background", author: "personalgraphic.official", source: "https://www.flickr.com/photos/198895458@N04/53097411519", ...CC0 },
  { name: "Blue tote", title: "Upcycled Tote Bag", author: "DeltaNewsHub", source: "https://www.flickr.com/photos/142938205@N05/28748428697", ...BY },
  { name: "Black hat", title: "Simplicity Unisex Timelessly Classic Manhattan Fedora Hat", author: "Shopping Guide 7", source: "https://www.flickr.com/photos/185449710@N03/49088852877", ...CC0 },
];

export default function CreditsPage() {
  return (
    <main className="credits-page">
      <p>
        <Link href="/">Back to Wardrobe AI</Link>
      </p>
      <h2>Credits</h2>

      <h3>Example look photos</h3>
      <p className="muted">Resized, with the background removed.</p>
      <ul>
        {PHOTOS.map((p) => (
          <li key={p.name}>
            {p.name}: “
            <a href={p.source} target="_blank" rel="noreferrer">
              {p.title}
            </a>
            ” by {p.author},{" "}
            <a href={p.url} target="_blank" rel="noreferrer">
              {p.license}
            </a>
          </li>
        ))}
      </ul>

      <h3>Software and models</h3>
      <ul>
        <li>
          Background removal:{" "}
          <a href="https://github.com/imgly/background-removal-js" target="_blank" rel="noreferrer">
            @imgly/background-removal
          </a>{" "}
          by IMG.LY, AGPL-3.0.
        </li>
        <li>
          Clothing tags:{" "}
          <a href="https://huggingface.co/Xenova/clip-vit-base-patch32" target="_blank" rel="noreferrer">
            CLIP ViT-B/32
          </a>{" "}
          (MIT) with Transformers.js (Apache-2.0).
        </li>
        <li>
          Virtual try-on:{" "}
          <a href="https://huggingface.co/spaces/fashn-ai/fashn-vton-1.5" target="_blank" rel="noreferrer">
            FASHN VTON v1.5
          </a>{" "}
          by FASHN AI (Apache-2.0).
        </li>
      </ul>

      <h3>Source code</h3>
      <p>
        The complete source code of this site is available at{" "}
        <a href="https://github.com/haneentarekalhafez/AI_Wardrobe" target="_blank" rel="noreferrer">
          github.com/haneentarekalhafez/AI_Wardrobe
        </a>
        .
      </p>
    </main>
  );
}
