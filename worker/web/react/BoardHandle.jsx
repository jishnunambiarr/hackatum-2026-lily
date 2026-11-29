import React, { useEffect, useRef } from "react";
import { GripVertical } from "lucide-react";

function move(panel, x, y) {
  const { width, height } = panel.getBoundingClientRect();
  panel.style.setProperty(
    "--board-left",
    Math.max(0, Math.min(innerWidth - width, x)) + "px",
  );
  panel.style.setProperty(
    "--board-top",
    Math.max(0, Math.min(innerHeight - height, y)) + "px",
  );
}

export function BoardHandle({ expanded }) {
  const handle = useRef(null);
  const drag = useRef(null);
  useEffect(() => {
    if (expanded) return;
    const panel = handle.current.closest("aside");
    function keepVisible() {
      if (!panel.style.getPropertyValue("--board-top")) return;
      const { left, top } = panel.getBoundingClientRect();
      move(panel, left, top);
    }
    keepVisible();
    window.addEventListener("resize", keepVisible);
    return () => window.removeEventListener("resize", keepVisible);
  }, [expanded]);
  return (
    <button
      ref={handle}
      type="button"
      className="board-handle"
      aria-label="Move whiteboard"
      title="Drag to move, or use arrow keys"
      disabled={expanded}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        const panel = e.currentTarget.closest("aside"),
          rect = panel.getBoundingClientRect();
        drag.current = {
          panel,
          dx: e.clientX - rect.left,
          dy: e.clientY - rect.top,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (drag.current) {
          const { panel, dx, dy } = drag.current;
          move(panel, e.clientX - dx, e.clientY - dy);
        }
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onKeyDown={(e) => {
        const delta = {
          ArrowLeft: [-16, 0],
          ArrowRight: [16, 0],
          ArrowUp: [0, -16],
          ArrowDown: [0, 16],
        }[e.key];
        if (delta) {
          e.preventDefault();
          const panel = e.currentTarget.closest("aside"),
            rect = panel.getBoundingClientRect();
          move(panel, rect.left + delta[0], rect.top + delta[1]);
        }
      }}
    >
      <GripVertical size={16} />
      Whiteboard
    </button>
  );
}
