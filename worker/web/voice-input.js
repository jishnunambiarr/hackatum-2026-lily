// Only an explicit send may submit a completed recognition session.
export function connectVoice({
  input,
  button,
  status,
  preview,
  available,
  beforeStart,
  changed,
  send,
}) {
  const Recognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  let session = null;
  const idle = "";
  function refresh() {
    button.disabled = !Recognition || !available();
    button.setAttribute(
      "aria-label",
      session ? "Finish recording" : "Record question",
    );
    button.setAttribute("aria-pressed", String(Boolean(session)));
    input.readOnly = Boolean(session);
  }
  function release() {
    const old = session;
    session = null; // Ignore delayed results from a finished or cancelled recording.
    clearTimeout(old?.timer);
    preview.textContent = "";
    refresh();
    changed(false);
    return old;
  }
  function cancel() {
    if (!session) return;
    const old = release();
    old.recognition.abort();
    status.textContent = "";
  }
  function finish(sendOnEnd = false) {
    if (!session || session.finishing) return;
    const current = session;
    current.finishing = true;
    current.sendOnEnd = sendOnEnd;
    status.textContent = "Finishing transcript…";
    clearTimeout(current.timer);
    current.timer = setTimeout(() => {
      if (session !== current) return;
      cancel();
      status.textContent =
        "Voice input timed out. Please try again or type your question.";
    }, 5000);
    current.recognition.stop();
  }
  function toggle() {
    if (session) return finish();
    if (!Recognition) {
      changed(false);
      status.textContent =
        "Voice isn't supported here. Type your question instead.";
      return;
    }
    if (!available()) return;
    beforeStart();
    try {
      const recognition = new Recognition();
      const current = {
        recognition,
        draft: input.value,
        transcript: "",
        timer: null,
      };
      session = current;
      recognition.lang = document.documentElement.lang || "en";
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.onstart = () => {
        if (session === current && !current.finishing) status.textContent = "";
      };
      recognition.onresult = (event) => {
        if (session !== current) return;
        const results = Array.from(event.results);
        current.transcript = results
          .filter((result) => result.isFinal)
          .map((result) => result[0].transcript)
          .join(" ");
        preview.textContent = results
          .map((result) => result[0].transcript)
          .join(" ")
          .slice(0, input.maxLength);
      };
      recognition.onerror = (event) => {
        if (session !== current) return;
        release();
        recognition.abort();
        const messages = {
          "not-allowed":
            "Microphone access was denied. Allow it in browser settings or type your question.",
          "service-not-allowed":
            "Speech recognition is unavailable. Please type your question.",
          "audio-capture":
            "No microphone is available. Connect one or type your question.",
          "no-speech": "No speech was heard. Try again or type your question.",
          network:
            "Speech recognition could not connect. Try again or type your question.",
        };
        status.textContent =
          messages[event.error] ||
          "Voice input stopped. Try again or type your question.";
      };
      recognition.onend = () => {
        if (session !== current) return;
        const value = [current.draft.trim(), current.transcript.trim()]
          .filter(Boolean)
          .join(" ");
        input.value = current.transcript.trim()
          ? value.slice(0, input.maxLength)
          : current.draft;
        release();
        status.textContent = !current.transcript.trim()
          ? "No speech was heard. Your original question is unchanged."
          : value.length > input.maxLength
            ? "Transcript reached the question limit. Review and shorten it before asking Lily."
            : "";
        input.focus();
        if (
          current.sendOnEnd &&
          current.transcript.trim() &&
          value.length <= input.maxLength
        )
          send(value);
      };
      refresh();
      changed(true);
      status.textContent = "";
      recognition.start();
      if (session === current)
        current.timer = setTimeout(() => {
          if (session === current) finish();
        }, 60000);
    } catch {
      const old = release();
      old?.recognition.abort();
      status.textContent =
        "Could not start voice input. Try again or type your question.";
    }
  }
  status.textContent = idle;
  button.onclick = toggle;
  refresh();
  return {
    cancel,
    toggle,
    submit: () => finish(true),
    refresh,
    busy: () => Boolean(session),
  };
}
