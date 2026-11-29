export function createDrawing(ink, panel, diagram) {
  const ctx = ink.getContext("2d");
  let board = { nodes: [], arrows: [] };
  function paint(mark, progress) {
    const w = ink.width,
      h = ink.height;
    ctx.clearRect(0, 0, w, h);
    const x = mark.x1 * w,
      y = mark.y1 * h,
      dx = (mark.x2 - mark.x1) * w,
      dy = (mark.y2 - mark.y1) * h;
    ctx.beginPath();
    if (mark.kind === "circle") {
      ctx.ellipse(
        x + dx / 2,
        y + dy / 2,
        Math.abs(dx / 2),
        Math.abs(dy / 2),
        0,
        -Math.PI / 2,
        2 * Math.PI * progress - Math.PI / 2,
      );
    } else {
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx * progress, y + dy * progress);
      if (progress === 1 && mark.kind === "pointer") {
        const angle = Math.atan2(dy, dx);
        for (const offset of [-0.5, 0.5]) {
          ctx.moveTo(x + dx, y + dy);
          ctx.lineTo(
            x + dx - 12 * Math.cos(angle + offset),
            y + dy - 12 * Math.sin(angle + offset),
          );
        }
      }
    }
    ctx.lineCap = "round";
    ctx.strokeStyle = "#222";
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = "#ffdb52";
    ctx.lineWidth = 3.5;
    ctx.stroke();
  }
  function drawBoard(commands) {
    for (const c of commands) {
      if (c.type === "node")
        board.nodes.push({ id: c.id, text: c.text, highlighted: false });
      else if (c.type === "arrow")
        board.arrows.push({ from: c.from, to: c.to, text: c.text });
      else {
        const node = board.nodes.find((n) => n.id === c.id);
        if (c.type === "highlight") node.highlighted = true;
        else if (c.type === "updateText") node.text = c.text;
      }
    }
  }

  function renderBoard(commands = [], progress = 1) {
    if (!board.nodes.length) return;
    panel.hidden = false;
    const g = diagram.getContext("2d");
    g.clearRect(0, 0, 800, 320);
    const positions = new Map(
      board.nodes.map((node, i) => {
        const angle = (2 * Math.PI * i) / board.nodes.length;
        return [
          node.id,
          board.nodes.length === 1
            ? [400, 160]
            : [400 + 240 * Math.cos(angle), 160 + 105 * Math.sin(angle)],
        ];
      }),
    );
    g.font = "16px system-ui";
    g.textAlign = "center";
    g.strokeStyle = "#315748";
    for (const edge of board.arrows) {
      const [x, y] = positions.get(edge.from),
        [tx, ty] = positions.get(edge.to);
      const angle = Math.atan2(ty - y, tx - x);
      const inset = Math.min(
        71 / Math.max(0.001, Math.abs(Math.cos(angle))),
        19 / Math.max(0.001, Math.abs(Math.sin(angle))),
      );
      const ex = tx - inset * Math.cos(angle),
        ey = ty - inset * Math.sin(angle);
      const added = commands.some(
        (c) => c.type === "arrow" && c.from === edge.from && c.to === edge.to,
      );
      const fraction = added ? progress : 1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (ex - x) * fraction, y + (ey - y) * fraction);
      if (fraction === 1)
        for (const offset of [-0.5, 0.5]) {
          g.moveTo(ex, ey);
          g.lineTo(
            ex - 12 * Math.cos(angle + offset),
            ey - 12 * Math.sin(angle + offset),
          );
        }
      g.stroke();
      g.fillStyle = "#262823";
      if (fraction === 1) g.fillText(edge.text, (x + tx) / 2, (y + ty) / 2 - 7);
    }
    for (const node of board.nodes) {
      const [x, y] = positions.get(node.id);
      g.globalAlpha = commands.some(
        (c) => c.type === "node" && c.id === node.id,
      )
        ? progress
        : 1;
      g.fillStyle = node.highlighted ? "#ffe18b" : "#e6f1eb";
      g.fillRect(x - 70, y - 18, 140, 36);
      g.fillStyle = "#18261f";
      g.fillText(node.text, x, y + 5, 132);
      g.globalAlpha = 1;
    }
    diagram.setAttribute(
      "aria-label",
      board.nodes.map((n) => n.text).join(", "),
    );
  }

  function clearInk() {
    ctx.clearRect(0, 0, ink.width, ink.height);
  }
  return {
    scene: () => board,
    resize(width, height) {
      ink.width = width;
      ink.height = height;
    },
    beginStep(commands) {
      clearInk();
      drawBoard(commands);
    },
    paintStep(step, progress) {
      if (step.mark) paint(step.mark, progress);
      if (step.commands.length) {
        panel.open = true;
        renderBoard(step.commands, progress);
      }
    },
    finish() {
      clearInk();
      if (board.nodes.length) renderBoard();
    },
    reset() {
      clearInk();
      board = { nodes: [], arrows: [] };
      panel.hidden = true;
      panel.open = false;
      diagram.getContext("2d").clearRect(0, 0, diagram.width, diagram.height);
      diagram.setAttribute("aria-label", "Concept diagram");
    },
  };
}
