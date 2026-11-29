export function createDrawing(ink, onBoard) {
  const ctx = ink.getContext("2d");
  let published = false;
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

  function clearInk() {
    ctx.clearRect(0, 0, ink.width, ink.height);
  }
  return {
    scene: () => board,
    resize(width, height) {
      ink.width = width;
      ink.height = height;
    },
    beginStep() {
      clearInk();
      published = false;
    },
    paintStep(step, progress, onRevealComplete) {
      if (step.mark) paint(step.mark, progress);
      if (step.commands.length && !published) {
        published = true;
        drawBoard(step.commands);
        onBoard(structuredClone(board), onRevealComplete);
      }
    },
    finish() {
      clearInk();
    },
    reset() {
      clearInk();
      board = { nodes: [], arrows: [] };
      onBoard(null);
    },
  };
}
