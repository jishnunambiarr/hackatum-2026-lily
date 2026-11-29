import React, { useEffect, useRef, useState } from "react";
import { Button } from "@radix-ui/themes";
import { ArrowRight, Play, Sparkles } from "lucide-react";

export function SampleSlide({ lecture, target, setStage }) {
  const ink = useRef(null);
  const stage = useRef(null);
  const [ready, setReady] = useState(false);
  useEffect(
    () => () =>
      setStage((current) => (current === stage.current ? null : current)),
    [setStage],
  );

  function load(event) {
    const image = event.currentTarget;
    stage.current = {
      kind: "slide",
      ink: ink.current,
      ready: () => image.complete && image.naturalWidth > 0,
      snapshot() {
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext("2d").drawImage(image, 0, 0);
        return canvas;
      },
    };
    setStage(stage.current);
    setReady(true);
  }
  function openChat() {
    document.querySelector('#lily-launcher[aria-expanded="false"]')?.click();
    document.getElementById("question")?.focus();
  }

  return (
    <section className="sample-slide" aria-labelledby="sample-slide-heading">
      <header className="page-heading">
        <div>
          <p className="eyebrow">AI 101 · Sample slide</p>
          <h1 id="sample-slide-heading">Testing a model on new data</h1>
        </div>
        <div className="sample-slide-actions">
          {target ? (
            <Button onClick={openChat} disabled={!ready}>
              <Sparkles size={16} /> Ask Lily
            </Button>
          ) : (
            <small>Sign in to ask Lily about this slide.</small>
          )}
          <Button asChild variant="soft">
            {lecture ? (
              <a href={"#/lecture/" + encodeURIComponent(lecture.id)}>
                <Play size={16} /> Continue to {lecture.title}
              </a>
            ) : (
              <a href="#/library">
                Browse lectures <ArrowRight size={16} />
              </a>
            )}
          </Button>
        </div>
      </header>
      <div className="sheet-paper sample-slide-frame">
        <img
          src="/images/sample-model-testing.svg"
          width={1120}
          height={630}
          alt="Training uses labeled cat and dog photos to fit a model. Testing gives the same model an unseen cat photo and compares its prediction with the known label."
          onLoad={load}
        />
        <canvas ref={ink} aria-hidden="true" />
      </div>
      <p className="sample-slide-question">
        Why test the model on a cat photo it has never seen?
      </p>
    </section>
  );
}
