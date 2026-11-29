import React, { useEffect, useState } from "react";
import { Tldraw, createShapeId, toRichText } from "tldraw";
import { getAssetUrlsByImport } from "@tldraw/assets/imports.vite";
import "tldraw/tldraw.css";

const assetUrls = getAssetUrlsByImport();
const nodeId = (id) => createShapeId("concept-" + id);

export default function ConceptBoard({ board }) {
  const [editor, setEditor] = useState(null);
  useEffect(() => {
    if (!editor) return;
    editor.run(
      () => {
        editor.updateInstanceState({ isReadonly: false });
        try {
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
            if (editor.getShape(id))
              editor.updateShape({ id, type: "geo", props });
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
          editor.zoomToFit({ inset: 24 });
        } finally {
          editor.updateInstanceState({ isReadonly: true });
        }
      },
      { history: "ignore" },
    );
  }, [editor, board]);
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
    </div>
  );
}
