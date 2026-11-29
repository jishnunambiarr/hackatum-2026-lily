import { connectAuth } from "./auth.js";
import { mountRoleViews } from "./professor.js";
import { connectVoice } from "./voice-input.js";
import { createDrawing } from "./drawing.js";
import { playVoice } from "./narration.js";
const el = (id) => document.getElementById(id);
const video = el("video");
const drawing = createDrawing(el("ink"), el("board"), el("diagram"));
let controller,
  utterance,
  stopVoice,
  animation,
  turn = 0,
  history = [],
  sharing = false;
function enableAsk() {
  voice.refresh();
  el("ask").disabled = voice.busy() || !el("question").value.trim();
}
function stopNarration() {
  utterance = null;
  window.speechSynthesis?.cancel();
  stopVoice?.();
  stopVoice = null;
  el("narration-status").textContent = "";
}
function cancel() {
  turn++;
  controller?.abort();
  stopNarration();
  cancelAnimationFrame(animation);
  drawing.finish();
  el("next").hidden = el("stop").hidden = true;
  el("next").onclick = null;
  setLilyState("idle");
}
function reset() {
  voice.cancel();
  cancel();
  history = [];
  sharing = false;
  drawing.reset();
  el("quiz").replaceChildren();
  el("messages").replaceChildren();
}
function openChat() {
  el("lily-chat").hidden = false;
  el("lily-launcher").setAttribute("aria-expanded", "true");
  el("question").focus();
}
function closeChat() {
  voice.cancel();
  cancel();
  el("lily-chat").hidden = true;
  el("lily-launcher").setAttribute("aria-expanded", "false");
  el("lily-launcher").focus();
}
function message(value, student = false) {
  const row = document.createElement("div");
  row.className = student ? "chat-message student" : "chat-message lily";
  if (!student) {
    const avatar = document.createElement("img");
    avatar.src = "/images/lily.png";
    avatar.alt = "Lily";
    row.append(avatar);
  }
  const body = document.createElement("p");
  body.textContent = value;
  row.append(body);
  el("messages").append(row);
  row.scrollIntoView({ block: "nearest" });
  return row;
}
el("lily-launcher").onclick = () =>
  el("lily-chat").hidden ? openChat() : closeChat();
el("close-chat").onclick = closeChat;
let teachingTarget = null,
  account = null,
  captionUrl = null,
  opens = 0,
  libraryLoads = 0;
let catalog = [],
  localLibrary = false,
  selectedCourse = "all",
  currentLecture = null;
function setLilyState(state) {
  el("lily-character").dataset.state = state;
  document
    .querySelectorAll(".chat-message.lily")
    .forEach((row) => (row.dataset.state = "idle"));
  if (state === "explaining")
    el("messages").lastElementChild?.setAttribute("data-state", state);
}
const voice = connectVoice({
  input: el("question"),
  button: el("record-question"),
  status: el("voice-status"),
  preview: el("voice-preview"),
  available: () => true,
  beforeStart: () => {
    video.pause();
    cancel();
  },
  changed: (active) => {
    el("voice-overlay").hidden = !active;
    setLilyState(active ? "listening" : "idle");
    if (!active) openChat();
    enableAsk();
  },
});
function record() {
  voice.toggle();
  if (!voice.busy()) openChat();
}
el("voice-start").onclick = record;
el("cancel-recording").onclick = () => voice.cancel();
document.addEventListener("keydown", (event) => {
  if (event.repeat || event.isComposing || event.altKey) return;
  if (
    (event.metaKey || event.ctrlKey) &&
    !event.shiftKey &&
    event.key.toLowerCase() === "k"
  ) {
    event.preventDefault();
    record();
  } else if (event.key === "Escape") {
    if (voice.busy()) voice.cancel();
    else closeChat();
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) voice.cancel();
});
window.addEventListener("pagehide", () => {
  voice.cancel();
  cancel();
});
const accountKey = (state) =>
  state ? state.mode + ":" + state.user?.id + ":" + state.role : "";
const updateViews = mountRoleViews({
  onLibraryChanged: () => loadLibrary(),
  onLeaveStudio: () => {
    video.pause();
    reset();
    opens++;
  },
});
function updateAccount(state, identityChanged) {
  const libraryChanged = accountKey(state) !== accountKey(account);
  account = state;
  teachingTarget = state?.target ?? null;
  if (identityChanged || libraryChanged) opens++;
  if (libraryChanged) {
    catalog = catalog.filter((item) => !item.remote);
    if (currentLecture?.remote) {
      currentLecture = null;
      showLibrary();
      route(false);
    }
    renderFilters();
    renderCatalog();
  }
  updateViews(state);
  if (identityChanged) {
    reset();
    sharing = false;
    el("question").value = "";
  }
  if (libraryChanged) loadLibrary().then(() => route(false));
  enableAsk();
}
async function startStudio() {
  try {
    const response = await fetch("/studio-config.json");
    if (!response.ok) throw Error();
    const { auth, localLibrary: local } = await response.json();
    localLibrary = local;
    if (auth) {
      el("local-account").hidden = true;
      await connectAuth(auth, updateAccount);
    } else if (localLibrary) {
      updateAccount(
        {
          mode: "local",
          target: {
            url: "/teach",
            headers: { "x-lily-client": "lecture-web" },
          },
        },
        false,
      );
    }
  } catch {
    el("local-account").textContent =
      "Could not load account settings. Refresh to retry.";
  }
  await loadLibrary();
  route(false);
}
const text = (tag, className, value) => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = value;
  return node;
};
function renderFilters() {
  const semester = el("semester").value;
  el("semester").replaceChildren(new Option("All semesters", "all"));
  [...new Set(catalog.map((item) => item.semester))].forEach((value) =>
    el("semester").add(new Option(value, value)),
  );
  el("semester").value = [...el("semester").options].some(
    (option) => option.value === semester,
  )
    ? semester
    : "all";
  const courses = [
    ...new Set(
      catalog
        .filter(
          (item) =>
            el("semester").value === "all" ||
            item.semester === el("semester").value,
        )
        .map((item) => item.course),
    ),
  ];
  if (!courses.includes(selectedCourse)) selectedCourse = "all";
  el("courses").replaceChildren();
  for (const course of ["all", ...courses]) {
    const button = text(
      "button",
      "",
      course === "all" ? "All courses" : course,
    );
    button.type = "button";
    button.setAttribute("aria-pressed", String(course === selectedCourse));
    button.onclick = () => {
      selectedCourse = course;
      [...el("courses").children].forEach((node) =>
        node.setAttribute("aria-pressed", String(node === button)),
      );
      showLibrary();
      renderCatalog();
    };
    el("courses").append(button);
  }
}
function renderCatalog() {
  const query = el("search").value.trim().toLocaleLowerCase();
  const items = catalog.filter(
    (item) =>
      (el("semester").value === "all" ||
        item.semester === el("semester").value) &&
      (selectedCourse === "all" || item.course === selectedCourse) &&
      (item.title + " " + item.course).toLocaleLowerCase().includes(query),
  );
  el("recording-grid").replaceChildren();
  for (const item of items) {
    const card = document.createElement("a");
    card.className = "recording";
    card.href = "#/lecture/" + encodeURIComponent(item.id);
    const thumb = document.createElement("div");
    thumb.className = "thumbnail";
    const image = document.createElement("img");
    image.src = item.poster;
    image.alt = "";
    image.loading = "lazy";
    image.width = 640;
    image.height = 360;
    thumb.append(image);
    if (item.demo) thumb.append(text("span", "badge", "Demo"));
    if (item.duration) thumb.append(text("span", "duration", item.duration));
    card.append(
      thumb,
      text("p", "recording-course", item.course),
      text("h2", "recording-title", item.title),
      text(
        "p",
        "recording-date",
        item.recorded
          ? new Date(item.recorded).toLocaleDateString(undefined, {
              year: "numeric",
              month: "short",
              day: "numeric",
            })
          : "Recording date not provided",
      ),
    );
    el("recording-grid").append(card);
  }
  el("result-count").textContent =
    items.length + (items.length === 1 ? " lecture" : " lectures");
  el("no-results").hidden = items.length > 0;
}
async function loadLibrary() {
  const loading = ++libraryLoads;
  const identity = account;
  el("reload-library").disabled = true;
  el("library-status").textContent = "Loading lectures…";
  try {
    const response = await fetch("/catalog.json");
    if (!response.ok) throw Error();
    const demos = await response.json();
    let published = [];
    let failure = false;
    try {
      if (identity?.mode === "supabase") {
        const { data, error } = await identity.client
          .from("lectures")
          .select("id,title,video_path,transcript_path")
          .not("published_at", "is", null)
          .order("created_at", { ascending: false });
        if (error) throw error;
        published = data.map((item) => ({
          ...item,
          remote: true,
          source: null,
        }));
      } else if (localLibrary) {
        const result = await fetch("/lectures");
        if (!result.ok) throw Error();
        published = (await result.json()).map((item) => ({
          ...item,
          source: "/lectures/" + item.id,
        }));
      }
    } catch {
      failure = true;
    }
    if (loading !== libraryLoads) return;
    catalog = [
      ...published.map((item) => ({
        ...item,
        course: "Published lectures",
        semester: "Unassigned semester",
        description:
          "Course details and materials have not been added to this recording yet.",
        poster: "/images/library.svg",
      })),
      ...demos.map((item) => ({
        ...item,
        source:
          !item.demo &&
          typeof item.source === "string" &&
          item.source.startsWith("/") &&
          new URL(item.source, location.origin).origin === location.origin
            ? item.source
            : null,
      })),
    ];
    renderFilters();
    renderCatalog();
    el("library-status").textContent = failure
      ? "Could not load published lectures. Refresh to retry. Demo courses are still available."
      : identity?.mode === "supabase" && !published.length
        ? "No published lectures yet. Explore the demo courses below."
        : "";
  } catch {
    if (loading === libraryLoads)
      el("library-status").textContent =
        "Could not load the lecture catalog. Refresh to retry.";
  } finally {
    if (loading === libraryLoads) el("reload-library").disabled = false;
  }
}
function setCaptions(blob) {
  video.querySelectorAll("track").forEach((track) => track.remove());
  if (captionUrl) URL.revokeObjectURL(captionUrl);
  captionUrl = blob ? URL.createObjectURL(blob) : null;
  if (!captionUrl) return;
  const track = document.createElement("track");
  track.kind = "captions";
  track.label = "Transcript";
  track.srclang = "en";
  track.default = true;
  track.src = captionUrl;
  video.append(track);
}
function showLibrary() {
  if (location.hash !== "#/library") location.hash = "/library";
}
async function route(focus = true) {
  const opening = ++opens;
  let id;
  try {
    id = location.hash.startsWith("#/lecture/")
      ? decodeURIComponent(location.hash.slice(10))
      : null;
  } catch {
    id = "invalid";
  }
  const lecture = catalog.find((item) => item.id === id);
  video.pause();
  reset();
  video.removeAttribute("src");
  setCaptions(null);
  video.removeAttribute("crossorigin");
  video.load();
  currentLecture = lecture ?? null;
  sharing = false;
  el("question").value = "";
  el("library-page").hidden = Boolean(lecture);
  el("lecture-page").hidden = !lecture;
  if (!lecture) {
    document.title = "Lily · Lecture library";
    if (id)
      el("library-status").textContent =
        "This lecture is not available. Choose another recording from the library.";
    renderCatalog();
    if (focus && document.activeElement !== el("search"))
      el("main-content").focus();
    enableAsk();
    return;
  }
  document.title = lecture.title + " · Lily";
  el("title").textContent = lecture.title;
  el("lecture-course").textContent = lecture.course;
  el("lecture-meta").textContent =
    lecture.semester +
    (lecture.duration ? " · " + lecture.duration : "") +
    (lecture.demo ? " · Demo lecture" : "");

  el("lecture-poster").src = lecture.poster;
  el("empty").hidden = Boolean(lecture.source || lecture.remote);
  video.hidden = !lecture.source && !lecture.remote;
  el("media-status").textContent =
    lecture.source || lecture.remote ? "Loading video…" : "";
  if (lecture.remote) {
    const identity = account;
    lecture.source = null;

    enableAsk();
    if (focus) el("title").focus();
    try {
      if (identity?.mode !== "supabase") throw Error();
      const storage = identity.client.storage;
      const [signed, captions] = await Promise.all([
        storage.from("lectures").createSignedUrl(lecture.video_path, 3600),
        lecture.transcript_path
          ? storage.from("lecture-captions").download(lecture.transcript_path)
          : null,
      ]);
      if (opening !== opens || accountKey(identity) !== accountKey(account))
        return;
      if (signed.error || captions?.error) throw Error();
      video.crossOrigin = "anonymous";
      setCaptions(captions?.data ?? null);
      lecture.source = signed.data.signedUrl;
    } catch {
      if (opening !== opens) return;
      el("media-status").textContent =
        "Could not open this recording. Return to the library and reopen it to retry.";
      enableAsk();
      return;
    }
  }
  if (lecture.source) video.src = lecture.source;

  enableAsk();
  if (focus) el("title").focus();
}
el("search").oninput = () => {
  showLibrary();
  renderCatalog();
};
el("semester").onchange = () => {
  renderFilters();
  showLibrary();
  renderCatalog();
};
el("clear-filters").onclick = () => {
  el("search").value = "";
  el("semester").value = "all";
  selectedCourse = "all";
  renderFilters();
  renderCatalog();
  el("search").focus();
};
el("reload-library").onclick = loadLibrary;
window.addEventListener("hashchange", () => {
  if (location.hash !== "#main-content") route();
});
video.onloadeddata = () => {
  el("media-status").textContent = "";
  enableAsk();
};
video.onplay = () => {
  // A queued play event can arrive after Ask Lily has already paused playback.
  if (!video.paused) reset();
};
video.onseeking = reset;
video.onerror = () => {
  reset();
  el("media-status").textContent =
    "This recording could not be played. Return to the library and reopen it, or try a browser that supports its codec.";
  enableAsk();
};
el("question").oninput = enableAsk;
el("stop").onclick = cancel;
function remember(value) {
  history.push(value.slice(0, 900));
  history = history.slice(-6);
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
function present(plan, voiceGrants, id) {
  let index = 0;
  function step() {
    if (id !== turn) return;
    if (index === plan.steps.length) {
      el("next").hidden = el("stop").hidden = true;
      el("next").onclick = null;
      setLilyState("idle");
      showCheck(plan.check);
      return;
    }
    const voiceGrant = voiceGrants?.[index];
    const current = plan.steps[index++];
    drawing.beginStep(current.commands);
    message(current.narration);
    remember("Lily: " + current.narration);
    let spoken = false,
      drawn = !current.mark && !current.commands.length,
      advanced = false,
      drawingStarted = false;
    function advance() {
      if (id !== turn || advanced || !spoken || !drawn) return;
      advanced = true;
      step();
    }
    function startDrawing() {
      if (id !== turn || drawn || drawingStarted) return;
      drawingStarted = true;
      const start = performance.now();
      function frame(now) {
        if (id !== turn || advanced) return;
        const p = matchMedia("(prefers-reduced-motion: reduce)").matches
          ? 1
          : Math.max(0, Math.min(1, (now - start) / 650));
        drawing.paintStep(current, p);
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
      stopNarration();
      startDrawing();
      spoken = true;
      advance();
    };
    if (voiceGrant && teachingTarget) {
      setLilyState("thinking");
      el("narration-status").textContent = "Preparing Lily’s voice…";
      stopVoice = playVoice(teachingTarget, current.narration, voiceGrant, {
        start() {
          setLilyState("explaining");
          el("narration-status").textContent = "";
          startDrawing();
        },
        end() {
          el("narration-status").textContent = "";
          startDrawing();
          spoken = true;
          advance();
        },
        unavailable() {
          setLilyState("idle");
          el("narration-status").textContent =
            "Audio unavailable. Read the caption or choose Next step.";
          startDrawing();
        },
      });
      return;
    }
    startDrawing();
    if (window.speechSynthesis) {
      setLilyState("explaining");
      const speech = new SpeechSynthesisUtterance(current.narration);
      utterance = speech;
      speech.onerror = () => {
        if (utterance === speech) setLilyState("idle");
      };
      speech.onend = () => {
        if (utterance === speech) {
          spoken = true;
          advance();
        }
      };
      window.speechSynthesis.speak(speech);
    } else setLilyState("idle");
  }
  step();
}
el("question-form").onsubmit = async (event) => {
  event.preventDefault();
  if (el("ask").disabled) return;
  const question = el("question").value.trim();
  if (!currentLecture?.source || video.readyState < 2) {
    message("Open a playable lecture to ask about it.");
    return;
  }
  if (!teachingTarget) {
    message("Sign in through Account to ask Lily.");
    return;
  }
  if (!sharing) {
    sharing = window.confirm(
      "Share the current lecture frame, your question, the diagram and recent dialogue with OpenAI? When voice is available, Lily’s narration is also shared with ElevenLabs for playback.",
    );
    if (!sharing) return;
  }
  video.pause();
  cancel();
  const id = turn;
  controller = new AbortController();
  el("quiz").replaceChildren();
  message(question, true);
  el("question").value = "";
  enableAsk();
  el("stop").hidden = false;
  setLilyState("thinking");
  try {
    const still = document.createElement("canvas");
    const scale = Math.min(
      1,
      1280 / Math.max(video.videoWidth, video.videoHeight),
    );
    still.width = Math.max(1, Math.round(video.videoWidth * scale));
    still.height = Math.max(1, Math.round(video.videoHeight * scale));
    still.getContext("2d").drawImage(video, 0, 0, still.width, still.height);
    drawing.resize(still.width, still.height);
    const response = await fetch(teachingTarget.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...teachingTarget.headers,
      },
      credentials: "omit",
      signal: controller.signal,
      body: JSON.stringify({
        authorized: sharing,
        voice: "elevenlabs",
        question,
        frame: still.toDataURL("image/jpeg", 0.78).split(",")[1],
        board: drawing.scene(),
        history,
      }),
    });
    const result = await response.json();
    if (id !== turn) return;
    if (!response.ok) throw Error(result.error);
    remember("Student: " + question);
    present(result.plan, result.voiceGrants, id);
  } catch (error) {
    if (id === turn) {
      cancel();
      message(error.message || "Couldn't answer. Please try again.");
    }
  }
};
startStudio();
