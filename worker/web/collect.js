// Measures which parts of a lecture video a learner watched and reports them
// to the events function for the professor's insights (#31, task 3.2).
//
//   const stop = collectWatch(video, {
//     lectureId,
//     target: { url: supabaseUrl + "/functions/v1/events", headers: () => ({ apikey, authorization }) },
//   });
//   // later, when the player goes away:
//   stop();
//
// A span is one continuous stretch of playback. It ends on pause, seek, end,
// a jump in playback or when the page is hidden. Spans are sent in batches
// every 30 seconds, when the page is hidden and on stop. target.headers may be
// an object or a function returning one; keep it synchronous so the last
// batch still leaves when the page closes. Only positions in the video are
// sent: the server derives who watched from the session.

const flushMs = 30000;
const minSpanSec = 1;
// Spans are sent in tenths of a second; compare them as whole tenths.
const tenths = (sec) => Math.round(sec * 10);
const longEnough = (from, to) =>
  tenths(to) - tenths(from) >= tenths(minSpanSec);
const maxQueued = 200;
// A time update further than this from the last one is a seek, not playback.
const jumpSec = 3;

let sessions = 0;

export function collectWatch(
  video,
  { lectureId, target, flushEvery = flushMs },
) {
  const sessionId = `${Date.now().toString(36)}-${(sessions++).toString(36)}`;
  let queue = [];
  let start = null;
  let last = null;
  let stopped = false;

  const round = (sec) => Math.round(sec * 10) / 10;
  const position = () =>
    Number.isFinite(video.currentTime) ? video.currentTime : null;

  function begin() {
    const at = position();
    if (at == null) return;
    start = last = at;
  }

  // Where the current span ends now. Events such as pause can fire after a
  // seek has already moved the position; then the span ended where it was.
  function here() {
    const at = position();
    if (at == null || last == null) return at ?? last;
    // Playback only moves forward, so any step back is a seek.
    return at < last || at - last > jumpSec * Math.max(1, video.playbackRate)
      ? last
      : at;
  }

  function close(at = last) {
    if (start != null && at != null && longEnough(start, at)) {
      queue.push({
        v: 1,
        type: "watch_span",
        surface: { kind: "lecture", id: lectureId },
        sessionId,
        at: round(start),
        to: round(at),
        occurredAt: new Date().toISOString(),
      });
      if (queue.length > maxQueued) queue = queue.slice(-maxQueued);
    }
    start = last = null;
  }

  function send({ keepalive = false } = {}) {
    if (!queue.length || !target?.url) return Promise.resolve();
    const events = queue;
    queue = [];
    let headers;
    try {
      headers =
        typeof target.headers === "function"
          ? target.headers()
          : (target.headers ?? {});
    } catch {
      queue = events.concat(queue);
      return Promise.resolve();
    }
    return fetch(target.url, {
      method: "POST",
      keepalive,
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ v: 1, events }),
    })
      .then((response) => {
        // A server error keeps the spans for the next batch; a refusal drops them.
        if (response.status >= 500) requeue(events);
      })
      .catch(() => requeue(events));
  }

  function requeue(events) {
    if (stopped) return;
    queue = events.concat(queue).slice(-maxQueued);
  }

  const listeners = {
    playing: () => {
      if (start == null) begin();
    },
    timeupdate: () => {
      const at = position();
      if (at == null || video.paused) return;
      if (start == null) return begin();
      if (here() !== at) {
        close();
        begin();
      } else last = at;
    },
    pause: () => close(here()),
    ended: () => close(here()),
    // The position has already moved when seeking fires, so end at the last one.
    seeking: () => close(),
    seeked: () => {
      if (!video.paused) begin();
    },
  };
  for (const [name, listener] of Object.entries(listeners))
    video.addEventListener(name, listener);

  // The page may never come back once hidden, so send what is known now.
  const hideListener = (e) => {
    if (e.type === "visibilitychange" && document.visibilityState !== "hidden")
      return;
    close(here());
    send({ keepalive: true });
    // Playback can continue in a background tab; carry on from here.
    if (e.type === "visibilitychange" && !video.paused) begin();
  };
  document.addEventListener("visibilitychange", hideListener);
  window.addEventListener("pagehide", hideListener);
  const timer = setInterval(() => {
    const at = position();
    // Report a long stretch as it happens and continue from here. A stretch
    // under a second keeps growing instead, so splitting never loses any.
    if (start != null && !video.paused && longEnough(start, at)) {
      close(at);
      begin();
    }
    send();
  }, flushEvery);

  if (!video.paused) begin();

  return function stop() {
    if (stopped) return Promise.resolve();
    close(here());
    for (const [name, listener] of Object.entries(listeners))
      video.removeEventListener(name, listener);
    document.removeEventListener("visibilitychange", hideListener);
    window.removeEventListener("pagehide", hideListener);
    clearInterval(timer);
    const sent = send({ keepalive: true });
    stopped = true;
    return sent;
  };
}
