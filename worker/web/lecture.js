import { connectAuth } from "./auth.js";
const el = (id) => document.getElementById(id);
const video = el("video");
const ink = el("ink");
const ctx = ink.getContext("2d");
let url,
  controller,
  utterance,
  animation,
  lectureId = null,
  sessionId = null,
  turn = 0;
let board = { nodes: [], arrows: [] },
  history = [];

let teachingTarget = null;
function updateTeachingTarget(target, identityChanged) {
  teachingTarget = target;
  if (identityChanged) {
    reset();
    el("grant").checked = false;
    el("question").value = "";
  }
  enableAsk();
}
async function startStudio() {
  try {
    const response = await fetch("/studio-config.json");
    if (!response.ok) throw new Error();
    const { auth, localLibrary } = await response.json();
    if (localLibrary) {
      el("local-library").hidden = false;
      loadLibrary();
    }
    if (auth) {
      await connectAuth(auth, updateTeachingTarget);
    } else if (localLibrary) {
      updateTeachingTarget(
        {
          url: "/teach",
          headers: { "x-lily-client": "lecture-web" },
        },
        false,
      );
    } else {
      el("account").hidden = false;
      el("account-status").textContent =
        "Tutoring is unavailable until Supabase is configured.";
    }
  } catch {
    el("account").hidden = false;
    el("account-status").textContent =
      "Could not load studio settings. Refresh to retry.";
  }
}
function enableAsk() {
  el("ask").disabled =
    !teachingTarget ||
    !el("grant").checked ||
    video.readyState < 2 ||
    !el("question").value.trim();
}
function cancel() {
  turn++;
  controller?.abort();
  window.speechSynthesis?.cancel();
  utterance = null;
  cancelAnimationFrame(animation);
  if (board.nodes.length) renderBoard();
  ctx.clearRect(0, 0, ink.width, ink.height);
  el("next").hidden = el("stop").hidden = true;
  el("next").onclick = null;
}
function reset() {
  cancel();
  board = { nodes: [], arrows: [] };
  history = [];
  el("board").hidden = true;
  el("board").open = false;
  el("diagram").setAttribute("aria-label", "Concept diagram");
  el("caption").textContent = "";
  el("quiz").replaceChildren();
  el("resume").hidden = true;
}
function openLecture(source, title, id = null) {
  reset();
  el("grant").checked = false;
  // Insights exist only for library lectures. Each opening gets a fresh anonymous session.
  lectureId = id;
  sessionId = id ? crypto.randomUUID() : null;
  el("share").checked = false;
  el("share-row").hidden = !id;
  el("insights-link").hidden = !id;
  if (id) el("insights-link").href = "/insights#" + id;
  el("question").value = "";
  el("ask").disabled = true;
  if (url) URL.revokeObjectURL(url);
  url = source.startsWith("blob:") ? source : null;
  video.src = source;
  el("title").textContent = title;
  el("empty").hidden = true;
}

el("file").onchange = () => {
  const file = el("file").files[0];
  if (!file) return;
  el("library").value = "";
  openLecture(URL.createObjectURL(file), file.name);
  el("file").value = "";
};

const library = el("library");
function addLecture(lecture) {
  if (
    !Array.from(library.options).some((option) => option.value === lecture.id)
  )
    library.add(new Option(lecture.title, lecture.id));
}
async function loadLibrary() {
  try {
    const result = await fetch("/lectures");
    if (!result.ok) throw Error();
    (await result.json()).forEach(addLecture);
  } catch {
    el("library-status").textContent =
      "Could not load the library. Refresh to retry.";
  }
}
library.onchange = () => {
  if (library.value)
    openLecture(
      "/lectures/" + library.value,
      library.selectedOptions[0].text,
      library.value,
    );
};
el("upload").onchange = async (event) => {
  const input = event.target;
  const file = input.files[0];
  if (!file) return;
  input.disabled = true;
  el("library-status").textContent = "Uploading lecture…";
  try {
    const result = await fetch("/lectures", {
      method: "POST",
      headers: {
        "content-type": file.type,
        "x-lily-client": "lecture-web",
        "x-lecture-name": encodeURIComponent(file.name),
      },
      body: file,
    });
    const lecture = await result.json();
    if (!result.ok) throw Error(lecture.error);
    addLecture(lecture);
    el("library-status").textContent = "Lecture added to the library.";
  } catch (error) {
    el("library-status").textContent =
      error.message || "Upload failed. Try again.";
  } finally {
    input.disabled = false;
    input.value = "";
  }
};
video.onloadeddata = enableAsk;
video.onplay = video.onseeking = reset;
video.onerror = () => {
  reset();
  el("caption").textContent = "This browser could not play that video.";
  enableAsk();
};
el("grant").onchange = () => {
  if (!el("grant").checked) reset();
  enableAsk();
};
el("question").oninput = enableAsk;
el("stop").onclick = () => {
  cancel();
  el("caption").textContent = "Stopped. Ask a follow-up or resume the lecture.";
};
el("resume").onclick = () =>
  video.play().catch(() => {
    el("caption").textContent = "Use the video controls to resume.";
  });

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
  el("board").hidden = false;
  const g = el("diagram").getContext("2d");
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
    g.globalAlpha = commands.some((c) => c.type === "node" && c.id === node.id)
      ? progress
      : 1;
    g.fillStyle = node.highlighted ? "#ffe18b" : "#e6f1eb";
    g.fillRect(x - 70, y - 18, 140, 36);
    g.fillStyle = "#18261f";
    g.fillText(node.text, x, y + 5, 132);
    g.globalAlpha = 1;
  }
  el("diagram").setAttribute(
    "aria-label",
    board.nodes.map((n) => n.text).join(", "),
  );
}
function showCheck(check) {
  const question = document.createElement("p");
  question.textContent = check.question;
  const feedback = document.createElement("p");
  el("quiz").replaceChildren(question);
  check.choices.forEach((text, i) => {
    const button = document.createElement("button");
    button.textContent = text;
    button.onclick = () => {
      feedback.textContent = i === check.answer ? "Correct." : check.hint;
    };
    el("quiz").append(button);
  });
  el("quiz").append(feedback);
}
function remember(text) {
  history.push(text.slice(0, 900));
  history = history.slice(-6);
}
function present(plan, id) {
  let index = 0;
  function step() {
    if (id !== turn) return;
    if (index === plan.steps.length) {
      el("next").hidden = el("stop").hidden = true;
      el("next").onclick = null;
      showCheck(plan.check);
      return;
    }
    const current = plan.steps[index++];
    ctx.clearRect(0, 0, ink.width, ink.height);
    drawBoard(current.commands);
    if (current.commands.length && !current.mark) el("board").open = true;
    el("caption").textContent = current.narration;
    remember("Lily: " + current.narration);
    let spoken = false,
      drawn = !current.mark && !current.commands.length,
      advanced = false;
    function advance() {
      if (id !== turn || advanced || !spoken || !drawn) return;
      advanced = true;
      step();
    }
    if (!drawn) {
      const start = performance.now();
      function frame(now) {
        if (id !== turn || advanced) return;
        const p = matchMedia("(prefers-reduced-motion: reduce)").matches
          ? 1
          : Math.max(0, Math.min(1, (now - start) / 650));
        if (current.mark) paint(current.mark, p);
        if (current.commands.length) renderBoard(current.commands, p);
        if (p < 1) animation = requestAnimationFrame(frame);
        else {
          drawn = true;
          advance();
        }
      }
      animation = requestAnimationFrame(frame);
    }
    el("next").hidden = false;
    el("next").onclick = () => {
      window.speechSynthesis?.cancel();
      spoken = true;
      advance();
    };
    if (window.speechSynthesis) {
      const speech = new SpeechSynthesisUtterance(current.narration);
      utterance = speech;
      speech.onend = () => {
        if (utterance === speech) {
          spoken = true;
          advance();
        }
      };
      window.speechSynthesis.speak(speech);
    }
  }
  step();
}
el("ask").onclick = async () => {
  if (el("ask").disabled) return;
  video.pause();
  cancel();
  const id = turn;
  controller = new AbortController();
  el("quiz").replaceChildren();
  el("resume").hidden = el("stop").hidden = false;
  el("caption").textContent = "Preparing your explanation…";
  try {
    const still = document.createElement("canvas");
    const scale = Math.min(
      1,
      1280 / Math.max(video.videoWidth, video.videoHeight),
    );
    ink.width = still.width = Math.max(1, Math.round(video.videoWidth * scale));
    ink.height = still.height = Math.max(
      1,
      Math.round(video.videoHeight * scale),
    );
    still.getContext("2d").drawImage(video, 0, 0, still.width, still.height);
    const question = el("question").value.trim();
    const response = await fetch(teachingTarget.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...teachingTarget.headers,
      },
      credentials: "omit",
      signal: controller.signal,
      body: JSON.stringify({
        authorized: el("grant").checked,
        question,
        frame: still.toDataURL("image/jpeg", 0.78).split(",")[1],
        board,
        history,
        ...(lectureId && el("share").checked
          ? { insights: true, lectureId, sessionId, atSec: video.currentTime }
          : {}),
      }),
    });
    const result = await response.json();
    if (id !== turn) return;
    if (!response.ok)
      throw Error(
        result.error || result.message || "Could not ask Lily. Try again.",
      );
    remember("Student: " + question);
    if (el("question").value.trim() === question) el("question").value = "";
    enableAsk();
    present(result.plan, id);
  } catch (error) {
    if (id !== turn) return;
    cancel();
    el("caption").textContent =
      error.message || "Could not explain this frame. Try again.";
  }
};

startStudio();
