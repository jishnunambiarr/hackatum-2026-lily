import React, { useLayoutEffect, useRef, useState } from "react";
import { Tldraw, createShapeId, toRichText } from "tldraw";
import { getAssetUrlsByImport } from "@tldraw/assets/imports.vite";
import "tldraw/tldraw.css";

const assetUrls = getAssetUrlsByImport();
const nodeId = (id) => createShapeId("concept-" + id);

export default function ConceptBoard({ board, active, onRevealComplete }) {
  const [editor, setEditor] = useState(null);
  const mascot = useRef(null);
  useLayoutEffect(() => {
    if (!editor) return;
    const changed = [];
    editor.run(
      () => {
        editor.updateInstanceState({ isReadonly: false });
        try {
          if (!board.nodes.length) {
            editor.deleteShapes([...editor.getCurrentPageShapeIds()]);
            return;
          }
          board.nodes.forEach((node, index) => {
            const id = nodeId(node.id);
            const props = {
              richText: toRichText(node.text),
              color: node.highlighted ? "orange" : "blue",
              fill: "semi",
              w: 210,
              h: 96,
              size: "s",
              font: "sans",
            };
            const existing = editor.getShape(id);
            if (
              existing &&
              existing.props.color === props.color &&
              JSON.stringify(existing.props.richText) ===
                JSON.stringify(props.richText)
            )
              return;
            changed.push(id);
            if (existing) editor.updateShape({ id, type: "geo", props });
            else
              editor.createShape({
                id,
                type: "geo",
                x: (index % 3) * 330,
                y: Math.floor(index / 3) * 220,
                props,
              });
          });
          board.arrows.forEach(({ from, to, text }) => {
            const id = createShapeId("edge-" + from.length + "-" + from + to);
            if (editor.getShape(id)) return;
            changed.push(id);
            editor.createShape({
              id,
              type: "arrow",
              props: { richText: toRichText(text), size: "s", font: "sans" },
            });
            editor.createBindings(
              [
                ["start", from],
                ["end", to],
              ].map(([terminal, node]) => ({
                type: "arrow",
                fromId: id,
                toId: nodeId(node),
                props: {
                  terminal,
                  normalizedAnchor: { x: 0.5, y: 0.5 },
                  isExact: false,
                  isPrecise: false,
                },
              })),
            );
          });
          const bounds = editor.getCurrentPageBounds();
          if (bounds && !editor.getViewportPageBounds().contains(bounds))
            editor.zoomToFit({ inset: 48 });
          else if (board.nodes.length === 1)
            editor.zoomToFit({ inset: 48, targetZoom: 1 });
        } finally {
          editor.updateInstanceState({ isReadonly: true });
        }
      },
      { history: "ignore" },
    );
    if (
      !onRevealComplete ||
      !active ||
      !changed.length ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      onRevealComplete?.();
      return;
    }
    const sprite = mascot.current,
      container = sprite.parentElement;
    const duration = Math.max(750, changed.length * 320);
    let frame,
      start = null,
      waitingSince = null;
    const touched = new Map();
    function restore() {
      sprite.hidden = true;
      for (const [shape, clip] of touched) shape.style.clipPath = clip;
    }
    function draw(now) {
      const shapes = changed.map((id) =>
        container.querySelector('[data-shape-id="' + CSS.escape(id) + '"]'),
      );
      waitingSince ??= now;
      if (start === null && !shapes.some(Boolean) && now - waitingSince < 750) {
        frame = requestAnimationFrame(draw);
        return;
      }
      start ??= now;
      const progress = Math.min(1, (now - start) / duration) * changed.length;
      const origin = container.getBoundingClientRect();
      for (const [index, shape] of shapes.entries()) {
        if (!shape) continue;
        const fraction = Math.max(0, Math.min(1, progress - index));
        if (!touched.has(shape)) touched.set(shape, shape.style.clipPath);
        shape.style.clipPath =
          fraction === 1
            ? touched.get(shape)
            : "inset(0 " + (1 - fraction) * 100 + "% 0 0)";
        if (progress >= index && progress < index + 1) {
          const rect = shape.getBoundingClientRect();
          sprite.hidden = false;
          sprite.style.transform =
            "translate(" +
            (rect.left - origin.left + fraction * rect.width - 12) +
            "px," +
            (rect.top -
              origin.top +
              rect.height / 2 -
              30 +
              3 * Math.sin(fraction * 10)) +
            "px)";
        }
      }
      if (progress < changed.length) frame = requestAnimationFrame(draw);
      else {
        restore();
        onRevealComplete();
      }
    }
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      restore();
    };
  }, [editor, board, active, onRevealComplete]);
  return (
    <div id="diagram" aria-label={board.nodes.map((n) => n.text).join(", ")}>
      <Tldraw
        hideUi
        autoFocus={false}
        assetUrls={assetUrls}
        licenseKey={import.meta.env.VITE_TLDRAW_LICENSE_KEY}
        onMount={(editor) => {
          editor.setCurrentTool("hand");
          editor.updateInstanceState({ isReadonly: true });
          setEditor(editor);
        }}
      />
      <img
        className="board-lily"
        ref={mascot}
        hidden
        src="/images/lily.png"
        alt=""
      />
    </div>
  );
}
