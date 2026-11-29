// The lecture player: video with Lily's ink layer, a chapter scrubber, what is
// on screen now, and chapters, transcript and slides that follow playback.
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Captions,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { clock } from "../../../supabase/functions/_shared/timeline.mjs";
import { openSlideDeck } from "../ingest/slides.js";
import "./player.css";

const speeds = [0.75, 1, 1.25, 1.5, 2];

function usePlayback(videoRef) {
  const [state, setState] = useState({
    time: 0,
    duration: 0,
    paused: true,
    muted: false,
    rate: 1,
  });
  useEffect(() => {
    const video = videoRef.current;
    const read = () =>
      setState({
        time: video.currentTime,
        duration: Number.isFinite(video.duration) ? video.duration : 0,
        paused: video.paused,
        muted: video.muted,
        rate: video.playbackRate,
      });
    const events = [
      "timeupdate",
      "durationchange",
      "loadedmetadata",
      "play",
      "pause",
      "seeked",
      "volumechange",
      "ratechange",
      "emptied",
    ];
    events.forEach((name) => video.addEventListener(name, read));
    return () =>
      events.forEach((name) => video.removeEventListener(name, read));
  }, [videoRef]);
  return state;
}

function Scrubber({ playback, timeline, onSeek }) {
  const length = playback.duration || timeline?.duration || 0;
  const [hover, setHover] = useState(null);
  const percent = (sec) => (length ? Math.min(100, (sec / length) * 100) : 0);
  const chapters = timeline?.segments ?? [];
  // Lectures without a timeline still seek; they just have no chapter tips.
  const hovered =
    hover === null || !timeline
      ? null
      : chapters[timeline.segmentIndexAt(hover * length)];
  return (
    <div
      className="scrubber"
      onMouseMove={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        setHover((event.clientX - box.left) / box.width);
      }}
      onMouseLeave={() => setHover(null)}
    >
      <div className="scrubber-track">
        {chapters.map((chapter) => (
          <span
            key={chapter.seq}
            className="scrubber-chapter"
            style={{
              left: percent(chapter.start_sec) + "%",
              width:
                percent(chapter.end_sec) - percent(chapter.start_sec) + "%",
            }}
          />
        ))}
        <span
          className="scrubber-fill"
          style={{ width: percent(playback.time) + "%" }}
        />
      </div>
      <input
        type="range"
        min="0"
        max={length || 0}
        step="0.1"
        value={Math.min(playback.time, length || 0)}
        disabled={!length}
        aria-label="Seek"
        aria-valuetext={`${clock(playback.time)} of ${clock(length)}`}
        onChange={(event) => onSeek(Number(event.target.value))}
      />
      {hovered && (
        <span
          className="scrubber-tip"
          style={{ left: Math.max(8, Math.min(92, hover * 100)) + "%" }}
        >
          {clock(hover * length)} · {hovered.title ?? "Untitled"}
        </span>
      )}
    </div>
  );
}

// Keeps the active row visible by scrolling the list only, never the page.
function useFollow(index, enabled) {
  const list = useRef(null);
  const reading = useRef(false);
  useEffect(() => {
    const box = list.current;
    const row = box?.querySelector('[aria-current="true"]');
    if (!enabled || !row || reading.current) return;
    box.scrollTop = row.offsetTop - box.clientHeight / 3;
  }, [index, enabled]);
  return {
    ref: list,
    onMouseEnter: () => (reading.current = true),
    onMouseLeave: () => (reading.current = false),
  };
}

function Chapters({ timeline, active, onSeek }) {
  const follow = useFollow(active, true);
  return (
    <ol className="player-list" {...follow}>
      {timeline.segments.map((segment, i) => (
        <li key={segment.seq}>
          <button
            type="button"
            aria-current={i === active}
            onClick={() => onSeek(segment.start_sec)}
          >
            <time>{clock(segment.start_sec)}</time>
            <span>
              <strong>{segment.title ?? "Untitled"}</strong>
              {segment.summary && <em>{segment.summary}</em>}
              {segment.slide_page && <small>Slide {segment.slide_page}</small>}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function Transcript({ timeline, active, onSeek }) {
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const rows = useMemo(
    () =>
      timeline.cues
        .map((cue, i) => ({ cue, i }))
        .filter(({ cue }) => cue.body.toLowerCase().includes(wanted)),
    [timeline, wanted],
  );
  const follow = useFollow(active, !wanted);
  return (
    <>
      <input
        className="player-search"
        type="search"
        placeholder="Search the transcript"
        aria-label="Search the transcript"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <ol className="player-list transcript" {...follow}>
        {rows.map(({ cue, i }) => (
          <li key={cue.start_sec}>
            <button
              type="button"
              aria-current={i === active}
              onClick={() => onSeek(cue.start_sec)}
            >
              <time>{clock(cue.start_sec)}</time>
              <span>{cue.body}</span>
            </button>
          </li>
        ))}
        {!rows.length && <li className="muted">No matching words.</li>}
      </ol>
    </>
  );
}

function Slides({ file, page, timeline, onSeek }) {
  const canvas = useRef(null);
  const [deck, setDeck] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true,
      opened;
    openSlideDeck(file).then(
      (next) => {
        opened = next;
        if (active) setDeck(next);
        else next.destroy();
      },
      () => active && setError("Could not open the slides."),
    );
    return () => {
      active = false;
      opened?.destroy();
    };
  }, [file]);
  const shown = page ?? 1;
  useEffect(() => {
    if (deck) deck.render(shown, canvas.current).catch(() => {});
  }, [deck, shown]);
  const jump = (to) => {
    const segment = timeline.segments.find((s) => s.slide_page === to);
    if (segment) onSeek(segment.start_sec);
  };
  const pages = [
    ...new Set(timeline.segments.map((s) => s.slide_page).filter(Boolean)),
  ].sort((a, b) => a - b);
  return (
    <div className="player-slides">
      {error ? (
        <p className="muted">{error}</p>
      ) : (
        <canvas ref={canvas} aria-label={"Slide " + shown} role="img" />
      )}
      <div className="slide-pages">
        {pages.map((number) => (
          <button
            key={number}
            type="button"
            aria-current={number === page}
            onClick={() => jump(number)}
          >
            {number}
          </button>
        ))}
      </div>
    </div>
  );
}

export function LecturePlayer({
  videoRef,
  inkRef,
  lecture,
  timeline,
  slides,
  onError,
}) {
  const playable = Boolean(lecture.source || lecture.remote);
  const playback = usePlayback(videoRef);
  const [tab, setTab] = useState("chapters");
  const [captions, setCaptions] = useState(true);
  const segmentIndex = timeline ? timeline.segmentIndexAt(playback.time) : -1;
  const segment = timeline?.segments[segmentIndex];
  const cueIndex = timeline ? timeline.cueIndexAt(playback.time) : -1;
  const video = () => videoRef.current;
  const seek = (sec) => {
    video().currentTime = Math.max(0, sec);
  };
  const toggle = () => {
    if (video().paused)
      video()
        .play()
        .catch(() => {});
    else video().pause();
  };
  useEffect(() => {
    const track = video().textTracks[0];
    if (track) track.mode = captions ? "showing" : "hidden";
  }, [captions, playback.duration]);
  function keys(event) {
    // Form controls keep their own keyboard behavior.
    if (event.target.closest("input, select, button")) return;
    if (event.key === " " || event.key === "k") toggle();
    else if (event.key === "ArrowLeft") seek(video().currentTime - 10);
    else if (event.key === "ArrowRight") seek(video().currentTime + 10);
    else return;
    event.preventDefault();
  }
  const tabs = [
    ["chapters", "Chapters"],
    ["transcript", "Transcript"],
    ...(slides ? [["slides", "Slides"]] : []),
  ];
  return (
    <div className={timeline ? "player with-panel" : "player"}>
      <div
        className="player-main"
        onKeyDown={keys}
        tabIndex={playable ? 0 : -1}
        aria-label="Lecture player"
        role="group"
      >
        <div id="stage">
          <video
            ref={videoRef}
            id="video"
            playsInline
            disablePictureInPicture
            hidden={!playable}
            aria-label="Lecture video"
            onClick={toggle}
            onError={onError}
          />
          <canvas ref={inkRef} id="ink" aria-hidden="true" />
          {!playable && (
            <div id="empty">
              <img src={lecture.poster} alt="" />
              <span className="demo-badge">Demo lecture</span>
              <h2>Recording coming soon</h2>
            </div>
          )}
        </div>
        {playable && (
          <>
            <Scrubber playback={playback} timeline={timeline} onSeek={seek} />
            <div className="player-controls">
              <button
                type="button"
                className="play"
                onClick={toggle}
                aria-label={playback.paused ? "Play" : "Pause"}
              >
                {playback.paused ? <Play size={18} /> : <Pause size={18} />}
              </button>
              <button
                type="button"
                onClick={() => seek(video().currentTime - 10)}
                aria-label="Back 10 seconds"
              >
                <RotateCcw size={16} />
              </button>
              <button
                type="button"
                onClick={() => seek(video().currentTime + 10)}
                aria-label="Forward 10 seconds"
              >
                <RotateCw size={16} />
              </button>
              <span className="player-time">
                {clock(playback.time)} / {clock(playback.duration)}
              </span>
              <select
                aria-label="Playback speed"
                value={playback.rate}
                onChange={(event) =>
                  (video().playbackRate = Number(event.target.value))
                }
              >
                {speeds.map((speed) => (
                  <option key={speed} value={speed}>
                    {speed}×
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setCaptions((on) => !on)}
                aria-label="Captions"
                aria-pressed={captions}
              >
                <Captions size={18} />
              </button>
              <button
                type="button"
                onClick={() => (video().muted = !video().muted)}
                aria-label={playback.muted ? "Unmute" : "Mute"}
              >
                {playback.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </button>
            </div>
          </>
        )}
        {segment && (
          <div className="now-card">
            <small>
              {segment.slide_page ? `Slide ${segment.slide_page} · ` : ""}
              {clock(segment.start_sec)}–{clock(segment.end_sec)}
            </small>
            <strong>{segment.title}</strong>
            {segment.summary && <p>{segment.summary}</p>}
          </div>
        )}
      </div>
      {timeline && (
        <aside className="player-panel" aria-label="Lecture contents">
          <div className="player-tabs" role="tablist">
            {tabs.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === "chapters" && (
            <Chapters timeline={timeline} active={segmentIndex} onSeek={seek} />
          )}
          {tab === "transcript" && (
            <Transcript timeline={timeline} active={cueIndex} onSeek={seek} />
          )}
          {tab === "slides" && slides && (
            <Slides
              file={slides}
              page={segment?.slide_page}
              timeline={timeline}
              onSeek={seek}
            />
          )}
        </aside>
      )}
    </div>
  );
}
