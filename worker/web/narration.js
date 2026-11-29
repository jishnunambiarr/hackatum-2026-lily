// Fetch and play only the current step. The returned function cancels both phases.
export function playVoice(
  target,
  text,
  voiceGrant,
  { start, end, unavailable },
) {
  const abort = new AbortController();
  let audio, url;
  const stop = () => {
    if (abort.signal.aborted) return;
    abort.abort();
    if (audio) {
      audio.onended = audio.onerror = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    if (url) URL.revokeObjectURL(url);
  };
  const fail = () => {
    if (abort.signal.aborted) return;
    stop();
    unavailable();
  };

  async function play() {
    try {
      const response = await fetch(target.url, {
        method: "POST",
        headers: { "content-type": "application/json", ...target.headers },
        credentials: "omit",
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]),
        body: JSON.stringify({ type: "narrate", text, voiceGrant }),
      });
      if (
        !response.ok ||
        !response.headers.get("content-type")?.startsWith("audio/")
      ) {
        fail();
        return;
      }
      const clip = await response.blob();
      if (abort.signal.aborted) return;
      url = URL.createObjectURL(clip);
      audio = new Audio(url);
      audio.onended = () => {
        if (abort.signal.aborted) return;
        stop();
        end();
      };
      audio.onerror = fail;
      await audio.play();
      if (!abort.signal.aborted) start();
    } catch {
      fail();
    }
  }
  play();
  return stop;
}
