import React, { useEffect, useRef, useState } from "react";
import { Badge, Button, ScrollArea, TextArea, Tooltip } from "@radix-ui/themes";
import {
  ArrowUp,
  Mic,
  Square,
  X,
  ChevronRight,
  Maximize2,
  Minimize2,
  Presentation,
  PanelsTopLeft,
  Eraser,
} from "lucide-react";
import { IconControl } from "./ui.jsx";
import { BoardHandle } from "./BoardHandle.jsx";
import { createTutor } from "./tutor.js";
import { connectVoice } from "../voice-input.js";
const ConceptBoard = React.lazy(() => import("./ConceptBoard.jsx"));
const emptyBoard = { nodes: [], arrows: [] };
export function Chat({ stage, sessionKey, target }) {
  const [open, setOpen] = useState(false),
    [expanded, setExpanded] = useState(false),
    [draft, setDraft] = useState(""),
    [messages, setMessages] = useState([]),
    [phase, setPhase] = useState("idle"),
    [active, setActive] = useState(false),
    [next, setNext] = useState(null),
    [quiz, setQuiz] = useState(null),
    [feedback, setFeedback] = useState(""),
    [narration, setNarration] = useState(""),
    [listening, setListening] = useState(false);
  const [board, setBoard] = useState(null),
    [requested, setRequested] = useState(false),
    [boardOpen, setBoardOpen] = useState(false);
  const [largeBoard, setLargeBoard] = useState(false);
  const sampleSlide = stage?.kind === "slide";
  const showSharing = Boolean(stage && target);
  let sharedMaterial = "the paused lecture frame";
  if (sampleSlide) {
    sharedMaterial = "the sample slide image";
  } else if (stage?.snapshot) {
    sharedMaterial = "the worksheet with your marks and linked lecture context";
  } else if (stage?.lectureId) {
    sharedMaterial += " and available transcript and slide context";
  }
  const sharingNotice = `Sending shares ${sharedMaterial}, your question, diagram, and recent chat with OpenAI. Narration may use ElevenLabs.`;
  const intent = useRef(false);
  intent.current = requested;
  const input = useRef(null),
    launcher = useRef(null),
    mic = useRef(null),
    voiceStatus = useRef(null),
    preview = useRef(null),
    last = useRef(null),
    engine = useRef(null),
    voice = useRef(null),
    currentTarget = useRef(target),
    openRef = useRef(false);
  currentTarget.current = target;
  openRef.current = open;
  useEffect(() => {
    const tutor = createTutor(() => currentTarget.current, {
      board: (scene, onRevealComplete) => {
        if (!scene) {
          setBoard(null);
          setBoardOpen(false);
          return;
        }
        const nextBoard = {
          scene,
          finishReveal() {
            if (!onRevealComplete) return;
            const complete = onRevealComplete;
            onRevealComplete = null;
            setBoard((current) =>
              current === nextBoard ? { scene } : current,
            );
            complete();
          },
        };
        setBoard(nextBoard);
        setBoardOpen(true);
      },
      phase: setPhase,
      active: setActive,
      next: (fn) => setNext(() => fn),
      quiz: (check) => {
        setQuiz(check);
        setFeedback("");
      },
      narration: setNarration,
      clear: () => setMessages([]),
      submitted: () => setDraft(""),
      message: (text, student = false) =>
        setMessages((old) => [
          ...old,
          { text, student, id: crypto.randomUUID() },
        ]),
    });
    engine.current = tutor;
    const dictation = connectVoice({
      input: input.current,
      button: mic.current,
      status: voiceStatus.current,
      preview: preview.current,
      available: () => true,
      send: (question) => tutor.ask(question, intent.current),
      beforeStart: () => {
        tutor.pause();
        tutor.cancel();
      },
      changed: (recording) => {
        setListening(recording);
        setPhase(recording ? "listening" : "idle");
        if (!recording) {
          setDraft(input.current.value);
          setOpen(true);
        }
      },
    });
    voice.current = dictation;
    const key = (e) => {
      if (e.repeat || e.isComposing || e.altKey) return;
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.shiftKey &&
        e.key.toLowerCase() === "k"
      ) {
        e.preventDefault();
        dictation.toggle();
        if (!dictation.busy()) setOpen(true);
      } else if (
        e.key === "Enter" &&
        dictation.busy() &&
        !e.shiftKey &&
        !e.ctrlKey &&
        !e.metaKey
      ) {
        e.preventDefault();
        dictation.submit();
      } else if (e.key === "Escape") {
        if (dictation.busy()) dictation.cancel();
        else if (openRef.current) {
          tutor.cancel();
          setOpen(false);
          launcher.current?.focus();
        }
      }
    };
    const visibility = () => {
        if (document.hidden) dictation.cancel();
      },
      leave = () => {
        dictation.cancel();
        tutor.cancel();
      };
    document.addEventListener("keydown", key);
    document.addEventListener("visibilitychange", visibility);
    addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("visibilitychange", visibility);
      removeEventListener("pagehide", leave);
      dictation.cancel();
      tutor.cancel();
    };
  }, []);
  useEffect(() => {
    voice.current?.cancel();
    engine.current?.reset();
    setDraft("");
    if (voiceStatus.current) voiceStatus.current.textContent = "";
  }, [sessionKey]);
  useEffect(() => {
    engine.current?.setStage(stage);
    if (!stage?.video) return;
    const onPlay = () => {
        if (!stage.video.paused) {
          voice.current?.cancel();
          engine.current?.reset();
        }
      },
      reset = () => {
        voice.current?.cancel();
        engine.current?.reset();
      };
    stage.video.addEventListener("play", onPlay);
    stage.video.addEventListener("seeking", reset);
    stage.video.addEventListener("error", reset);
    return () => {
      stage.video.removeEventListener("play", onPlay);
      stage.video.removeEventListener("seeking", reset);
      stage.video.removeEventListener("error", reset);
      engine.current?.cancel();
    };
  }, [stage]);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => {
    if (open) last.current?.scrollIntoView({ block: "nearest" });
  }, [messages, open]);
  function close() {
    voice.current?.cancel();
    engine.current?.cancel();
    setOpen(false);
    launcher.current?.focus();
  }
  function record() {
    voice.current.toggle();
    if (!voice.current.busy()) setOpen(true);
  }
  function submit(e) {
    e.preventDefault();
    if (draft.trim() && !listening) engine.current.ask(draft.trim(), requested);
  }
  return (
    <>
      <Tooltip content="Ask Lily · ⌘ K">
        <button
          ref={launcher}
          id="lily-launcher"
          className="lily-launcher"
          aria-label="Open Lily chat"
          aria-expanded={open}
          aria-controls="lily-chat"
          onClick={() => (open ? close() : setOpen(true))}
        >
          <img
            id="lily-character"
            src="/images/lily.png"
            alt=""
            data-state={phase}
          />
          <span className="launcher-dot" />
        </button>
      </Tooltip>
      <section
        id="lily-chat"
        className={`chat ${expanded ? "expanded" : ""}`}
        role="dialog"
        aria-label="Lily chat"
        hidden={!open}
      >
        <header className="chat-header">
          <div className="chat-identity">
            <img src="/images/lily.png" alt="" />
            <div>
              <strong>Lily</strong>
              <span>
                <i />
                Lecture companion
              </span>
            </div>
          </div>
          <div>
            <IconControl
              label={expanded ? "Compact chat" : "Expand chat"}
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </IconControl>
            <IconControl label="Close chat" id="close-chat" onClick={close}>
              <X size={18} />
            </IconControl>
          </div>
        </header>
        <ScrollArea className="chat-scroll" type="auto">
          <div className="chat-body">
            <div id="messages" role="log" aria-live="polite">
              {messages.map((m, i) => (
                <div
                  key={m.id}
                  className={"chat-message " + (m.student ? "student" : "lily")}
                  data-state={
                    !m.student && i === messages.length - 1 ? phase : "idle"
                  }
                >
                  {!m.student && <img src="/images/lily.png" alt="Lily" />}
                  <p>{m.text}</p>
                </div>
              ))}
            </div>
            {phase === "thinking" && (
              <div
                className="typing-indicator"
                role="status"
                aria-label="Lily is thinking"
              >
                <span />
                <span />
                <span />
              </div>
            )}
            {quiz && (
              <div id="quiz" className="quiz">
                <p>{quiz.question}</p>
                <div>
                  {quiz.choices.map((choice, i) => (
                    <Button
                      key={choice}
                      size="1"
                      variant="soft"
                      onClick={() =>
                        setFeedback(i === quiz.answer ? "Correct." : quiz.hint)
                      }
                    >
                      {choice}
                    </Button>
                  ))}
                </div>
                <p role="status">{feedback}</p>
              </div>
            )}
            <div ref={last} />
          </div>
        </ScrollArea>
        {next && (
          <div className="step-controls">
            <Button variant="soft" size="1" id="next" onClick={next}>
              Next step
              <ChevronRight size={14} />
            </Button>
          </div>
        )}
        <p id="narration-status" className="chat-status" role="status">
          {narration}
        </p>
        <p
          ref={voiceStatus}
          id="voice-status"
          className="chat-status"
          role="status"
        />
        <form id="question-form" className="composer" onSubmit={submit}>
          <TextArea
            ref={input}
            id="question"
            aria-label="Message Lily"
            aria-describedby={showSharing ? "chat-sharing" : undefined}
            maxLength={1200}
            placeholder={
              sampleSlide
                ? "Ask about this slide…"
                : stage?.snapshot
                  ? "Ask about this problem…"
                  : "Ask about this lecture…"
            }
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            resize="none"
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                submit(e);
              }
            }}
          />
          <div className="composer-actions">
            <IconControl
              type="button"
              label="Explain on whiteboard"
              aria-pressed={requested}
              variant={requested ? "solid" : "ghost"}
              onClick={() => {
                setRequested(!requested);
                if (!requested) setBoardOpen(true);
              }}
            >
              <Presentation size={18} />
            </IconControl>
            {board && !boardOpen && (
              <IconControl
                type="button"
                label="Open diagram"
                onClick={() => setBoardOpen(true)}
              >
                <PanelsTopLeft size={18} />
              </IconControl>
            )}
            <IconControl
              label="Record question"
              id="voice-start"
              type="button"
              onClick={record}
            >
              <Mic size={18} />
            </IconControl>
            <kbd>⌘ K</kbd>
            <span className="composer-spacer" />
            {active ? (
              <IconControl
                label="Stop response"
                id="stop"
                type="button"
                variant="soft"
                onClick={() => engine.current.cancel()}
              >
                <Square size={15} fill="currentColor" />
              </IconControl>
            ) : null}
            <IconControl
              label="Send message"
              id="ask"
              type="submit"
              variant="solid"
              disabled={!draft.trim() || listening}
            >
              <ArrowUp size={18} />
            </IconControl>
          </div>
        </form>
        {showSharing && (
          <p id="chat-sharing" className="chat-status">
            {sharingNotice}
          </p>
        )}
      </section>
      {open && boardOpen && (
        <aside
          id="board"
          className={largeBoard ? "concept-board large-board" : "concept-board"}
          aria-label="Concept whiteboard"
        >
          <header>
            <BoardHandle expanded={largeBoard} />
            <IconControl
              label="Clear whiteboard"
              disabled={!board}
              onClick={() => {
                engine.current.clearBoard();
                setBoardOpen(true);
              }}
            >
              <Eraser size={16} />
            </IconControl>
            <IconControl
              label={largeBoard ? "Reduce whiteboard" : "Expand whiteboard"}
              onClick={() => setLargeBoard((v) => !v)}
            >
              {largeBoard ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </IconControl>
            <IconControl
              label="Close whiteboard"
              onClick={() => {
                setBoardOpen(false);
                board?.finishReveal?.();
              }}
            >
              <X size={16} />
            </IconControl>
          </header>
          <React.Suspense fallback={<p>Opening board…</p>}>
            <ConceptBoard
              board={board?.scene ?? emptyBoard}
              onRevealComplete={board?.finishReveal}
              active={active}
            />
          </React.Suspense>
        </aside>
      )}
      <div id="voice-overlay" className="voice-overlay" hidden={!listening}>
        <button
          ref={mic}
          id="record-question"
          className="recording-orb"
          aria-label="Finish recording"
          aria-describedby={showSharing ? "voice-sharing" : undefined}
        >
          <Mic size={28} />
        </button>
        <div className="waveform" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((i) => (
            <i key={i} style={{ animationDelay: `${i * 100}ms` }} />
          ))}
        </div>
        <div className="voice-copy">
          <p ref={preview} id="voice-preview" />
          {showSharing && <small id="voice-sharing">{sharingNotice}</small>}
          <small>Enter to send · Esc to cancel</small>
        </div>
        <IconControl
          label="Cancel recording"
          id="cancel-recording"
          onClick={() => voice.current.cancel()}
        >
          <X size={16} />
        </IconControl>
      </div>
    </>
  );
}
