import type { Metadata } from "next";
import Link from "next/link";
import { PHOTO_CREDITS } from "@/lib/seed";

export const metadata: Metadata = { title: "Photo credits | Wardrobe AI" };

export default function CreditsPage() {
  return (
    <main className="credits-page">
      <p>
        <Link href="/">Back to Wardrobe AI</Link>
      </p>
      <h2>Photo credits</h2>
      <p>The demo clothes were resized and had their backgrounds removed.</p>
      <ul className="credits">
        {PHOTO_CREDITS.map(({ name, credit }) => (
          <li key={name}>
            {name}: “
            <a href={credit.source} target="_blank" rel="noreferrer">
              {credit.title}
            </a>
            ” by {credit.author},{" "}
            <a href={credit.licenseUrl} target="_blank" rel="noreferrer">
              {credit.license}
            </a>
          </li>
        ))}
      </ul>
      <p>
        Background removal by{" "}
        <a href="https://github.com/imgly/background-removal-js" target="_blank" rel="noreferrer">
          IMG.LY
        </a>{" "}
        (AGPL-3.0).{" "}
        <a href="https://github.com/haneentarekalhafez/AI_Wardrobe" target="_blank" rel="noreferrer">
          App source code
        </a>
      </p>
    </main>
  );
}
