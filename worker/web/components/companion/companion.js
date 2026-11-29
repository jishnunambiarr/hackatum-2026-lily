// Lily, the floating companion on every page: chat, dictation, narration and
// drawing. A lecture page lends it the player with attach() and takes it back
// with detach().
import { store } from "../../store.js";
import { createDrawing } from "./drawing.js";
import { playVoice } from "./narration.js";
import { connectVoice } from "./voice-input.js";

const el = (id) => document.getElementById(id);
let api = null;

export const companion = {
  attach: (stage) => api?.attach(stage),
  detach: () => api?.detach(),
};

export function startCompanion() {
  const drawing = createDrawing(el("board"), el("diagram"));
  let video = null,
    listeners = null,
    controller,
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
      video?.pause();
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
      button.className = "btn btn-small";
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
      const { target } = store.get();
      if (voiceGrant && target) {
        setLilyState("thinking");
        el("narration-status").textContent = "Preparing Lily’s voice…";
        stopVoice = playVoice(target, current.narration, voiceGrant, {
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
    if (!video?.getAttribute("src") || video.readyState < 2) {
      message("Open a playable lecture to ask about it.");
      return;
    }
    const { target } = store.get();
    if (!target) {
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
      const response = await fetch(target.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...target.headers,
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

  el("lily-launcher").onclick = () =>
    el("lily-chat").hidden ? openChat() : closeChat();
  el("close-chat").onclick = closeChat;
  el("question").oninput = enableAsk;
  el("stop").onclick = cancel;
  // Moving to another page, or changing account, ends the teaching session.
  function endSession() {
    reset();
    el("question").value = "";
    enableAsk();
  }
  document.addEventListener("lily:route", endSession);
  let user = null;
  store.subscribe((state) => {
    const next = state.user?.id ?? null;
    if (next !== user) {
      user = next;
      endSession();
    } else enableAsk();
  });

  api = {
    attach(stage) {
      video = stage.video;
      drawing.attach(stage.ink);
      listeners = new AbortController();
      const on = (name, handler) =>
        video.addEventListener(name, handler, { signal: listeners.signal });
      on("loadeddata", enableAsk);
      // A queued play event can arrive after Ask Lily has already paused playback.
      on("play", () => {
        if (!video.paused) reset();
      });
      on("seeking", reset);
      on("error", () => {
        reset();
        enableAsk();
      });
    },
    detach() {
      listeners?.abort();
      video?.pause();
      reset();
      video = null;
      drawing.attach(null);
    },
  };
  enableAsk();
}
