"use client";

// Optional background removal with @imgly/background-removal (AGPL-3.0), run in the browser.
// The library and its model are loaded only when the button is clicked. Whatever
// happens here, the original photo stays available and can always be saved.

import { useRef, useState } from "react";
import { resizeImage } from "@/lib/images";
import { useObjectUrl } from "@/lib/useObjectUrl";

interface Props {
  original: Blob;
  displayEdited: boolean;
  onUseEdited: (blob: Blob) => void;
  onRestoreOriginal: () => void;
}

type State =
  | { kind: "idle" }
  | { kind: "working"; text: string }
  | { kind: "preview"; blob: Blob }
  | { kind: "error"; text: string };

export function BackgroundRemover({ original, displayEdited, onUseEdited, onRestoreOriginal }: Props) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const run = useRef(0);
  const previewUrl = useObjectUrl(state.kind === "preview" ? state.blob : null);

  async function remove() {
    const id = ++run.current;
    setState({ kind: "working", text: "Loading background removal model…" });
    try {
      const { removeBackground } = await import("@imgly/background-removal");
      // Work on a moderate-size copy so phones do not run out of memory.
      const input = await resizeImage(original, 1024, "image/png");
      const out = await removeBackground(input, {
        model: "isnet_quint8",
        output: { format: "image/png" },
        progress: (key: string, current: number, total: number) => {
          if (id !== run.current) return;
          if (key.startsWith("fetch") && total > 0) {
            setState({ kind: "working", text: `Downloading model… ${Math.round((current / total) * 100)}%` });
          } else if (key.startsWith("compute")) {
            setState({ kind: "working", text: "Removing background…" });
          }
        },
      });
      if (id !== run.current) return;
      setState({ kind: "preview", blob: out });
    } catch (e) {
      if (id !== run.current) return;
      console.warn("Background removal failed", e);
      setState({
        kind: "error",
        text: "Background removal could not load in this browser. The original photo will be saved.",
      });
    }
  }

  if (state.kind === "preview" && previewUrl) {
    return (
      <div className="bg-preview">
        <div className="thumb cutout">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewUrl} alt="Background removed preview" />
        </div>
        <div className="bg-preview-actions">
          <button
            type="button"
            className="btn btn-accent"
            onClick={() => {
              onUseEdited(state.blob);
              setState({ kind: "idle" });
            }}
          >
            Use this
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setState({ kind: "idle" })}>
            Keep original
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {displayEdited ? (
        <button type="button" className="btn btn-ghost" onClick={onRestoreOriginal}>
          Restore original photo
        </button>
      ) : (
        <button type="button" className="btn btn-ghost" onClick={remove} disabled={state.kind === "working"}>
          {state.kind === "working" ? "Working…" : "Remove background"}
        </button>
      )}
      {state.kind === "working" && (
        <p className="hint bg-status">
          <span className="spinner" aria-hidden /> {state.text}
        </p>
      )}
      {state.kind === "error" && <p className="error-text bg-status">{state.text}</p>}
    </>
  );
}
