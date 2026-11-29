import { createDrawing } from "../drawing.js";
import { playVoice } from "../narration.js";
// Owns asynchronous playback and canvas operations; React owns all visible state.
export function createTutor(getTarget, ui) {
  let stage = null,
    drawing = createDrawing(document.createElement("canvas"), ui.board),
    controller,
    utterance,
    stopVoice,
    animation,
    turn = 0,
    history = [],
    sharing = false;
  function remember(value) {
    history.push(value.slice(0, 900));
    history = history.slice(-6);
  }
  function stopNarration() {
    utterance = null;
    window.speechSynthesis?.cancel();
    stopVoice?.();
    stopVoice = null;
    ui.narration("");
  }
  function cancel() {
    turn++;
    controller?.abort();
    stopNarration();
    cancelAnimationFrame(animation);
    drawing.finish();
    ui.active(false);
    ui.next(null);
    ui.phase("idle");
  }
  function reset() {
    cancel();
    history = [];
    sharing = false;
    drawing.reset();
    ui.quiz(null);
    ui.clear();
  }
  function present(plan, voiceGrants, id, whiteboard) {
    let index = 0;
    function step() {
      if (id !== turn) return;
      if (index === plan.steps.length) {
        ui.active(false);
        ui.next(null);
        ui.phase("idle");
        ui.quiz(plan.check);
        return;
      }
      const teachingTarget = getTarget();
      const voiceGrant = voiceGrants?.[index];
      const stepData = plan.steps[index++];
      const current = whiteboard ? { ...stepData, mark: null } : stepData;
      drawing.beginStep();
      ui.message(current.narration);
      remember("Lily: " + current.narration);
      let spoken = false,
        inkDrawn = !current.mark,
        boardDrawn = !current.commands.length,
        advanced = false,
        drawingStarted = false;
      function advance() {
        if (id !== turn || advanced || !spoken || !inkDrawn || !boardDrawn)
          return;
        advanced = true;
        step();
      }
      function startDrawing() {
        if (id !== turn || (inkDrawn && boardDrawn) || drawingStarted) return;
        drawingStarted = true;
        const start = performance.now();
        function frame(now) {
          if (id !== turn || advanced) return;
          const p = matchMedia("(prefers-reduced-motion: reduce)").matches
            ? 1
            : Math.max(0, Math.min(1, (now - start) / 650));
          drawing.paintStep(current, p, () => {
            boardDrawn = true;
            advance();
          });
          if (!inkDrawn && p < 1) animation = requestAnimationFrame(frame);
          else {
            inkDrawn = true;
            advance();
          }
        }
        animation = requestAnimationFrame(frame);
      }

      ui.next(() => {
        stopNarration();
        startDrawing();
        spoken = true;
        advance();
      });
      if (voiceGrant && teachingTarget) {
        ui.phase("thinking");
        ui.narration("Preparing Lily’s voice…");
        stopVoice = playVoice(teachingTarget, current.narration, voiceGrant, {
          start() {
            ui.phase("explaining");
            ui.narration("");
            startDrawing();
          },
          end() {
            ui.narration("");
            startDrawing();
            spoken = true;
            advance();
          },
          unavailable() {
            ui.phase("idle");
            ui.narration(
              "Audio unavailable. Read the caption or choose Next step.",
            );
            startDrawing();
          },
        });
        return;
      }
      startDrawing();
      if (window.speechSynthesis) {
        ui.phase("explaining");
        const speech = new SpeechSynthesisUtterance(current.narration);
        utterance = speech;
        speech.onerror = () => {
          if (utterance === speech) ui.phase("idle");
        };
        speech.onend = () => {
          if (utterance === speech) {
            spoken = true;
            advance();
          }
        };
        window.speechSynthesis.speak(speech);
      } else ui.phase("idle");
    }
    step();
  }

  async function ask(question, whiteboard = false) {
    const video = stage?.video,
      teachingTarget = getTarget(),
      sampleSlide = stage?.kind === "slide";
    if (
      stage?.snapshot
        ? !stage.ready()
        : !video?.getAttribute("src") || video.readyState < 2
    ) {
      ui.message("Open a playable lecture to ask about it.");
      return;
    }
    if (!teachingTarget) {
      ui.message("Sign in through Account to ask Lily.");
      return;
    }
    if (!sharing && !sampleSlide) {
      sharing = window.confirm(
        "Share the current lecture frame or worksheet with your marks, the lecture transcript and slide text up to this moment, your question, the diagram and recent dialogue with OpenAI? When voice is available, Lily’s narration is also shared with ElevenLabs for playback.",
      );
      if (!sharing) return;
    }
    video?.pause();
    cancel();
    const id = turn;
    controller = new AbortController();
    ui.quiz(null);
    ui.message(question, true);
    ui.submitted();
    ui.active(true);
    ui.phase("thinking");
    try {
      let still;
      if (stage.snapshot) still = stage.snapshot();
      else {
        still = document.createElement("canvas");
        const scale = Math.min(
          1,
          1280 / Math.max(video.videoWidth, video.videoHeight),
        );
        still.width = Math.max(1, Math.round(video.videoWidth * scale));
        still.height = Math.max(1, Math.round(video.videoHeight * scale));
        still
          .getContext("2d")
          .drawImage(video, 0, 0, still.width, still.height);
      }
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
          authorized: sharing || sampleSlide,
          context:
            stage.snapshot && !sampleSlide
              ? {
                  id: stage.id,
                  kind: stage.kind,
                  course: stage.courseTitle,
                  example: stage.example,
                  lectures: stage.lectures,
                }
              : stage.lectureId
                ? {
                    kind: "lecture",
                    id: stage.lectureId,
                    atSec: Math.round(video.currentTime * 10) / 10,
                  }
                : undefined,
          whiteboard,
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
      if (result.citations?.length)
        ui.message(
          "Looking at " +
            result.citations
              .map((c) => c.label + (c.page ? ` (slide ${c.page})` : ""))
              .join(", "),
        );
      present(result.plan, result.voiceGrants, id, whiteboard);
    } catch (error) {
      if (id === turn) {
        cancel();
        ui.message(error.message || "Couldn't answer. Try again.");
      }
    }
  }
  return {
    ask,
    cancel,
    reset,
    clearBoard() {
      cancel();
      drawing.reset();
      ui.quiz(null);
    },
    setStage(next) {
      reset();
      stage = next;
      drawing = createDrawing(
        next?.ink ?? document.createElement("canvas"),
        ui.board,
      );
    },
    pause() {
      stage?.video?.pause();
    },
  };
}
