import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Software notices | Wardrobe AI" };

/** Notices the software licenses ask for, including where to get this site's source code (AGPL-3.0). */
export default function NoticesPage() {
  return (
    <main className="notices-page">
      <p>
        <Link href="/">Back to Wardrobe AI</Link>
      </p>
      <h2>Software notices</h2>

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
        Because this site uses AGPL-3.0 software, its complete source code is available at{" "}
        <a href="https://github.com/haneentarekalhafez/AI_Wardrobe" target="_blank" rel="noreferrer">
          github.com/haneentarekalhafez/AI_Wardrobe
        </a>
        .
      </p>
    </main>
  );
}
