const encoder = new TextEncoder();
const defaultVoice = "OZ0L6eISlOejga3XjDFt"; // Talia – Warm Soft Guide
const grantLifetime = 10 * 60 * 1000;

export function createNarration(env, fetchUpstream) {
  const apiKey = env.ELEVENLABS_API_KEY;
  if (!apiKey) return null;
  const voice = env.ELEVENLABS_VOICE_ID || defaultVoice;
  const key = crypto.subtle.importKey(
    "raw",
    encoder.encode("lily-narration-v1:" + apiKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
  const message = (user, text, expires) =>
    encoder.encode(JSON.stringify([user, text, expires]));

  return {
    async authorizeSteps(steps, user) {
      const expires = String(Date.now() + grantLifetime);
      return Promise.all(
        steps.map(async (step) => {
          const signature = await crypto.subtle.sign(
            "HMAC",
            await key,
            message(user, step.narration, expires),
          );
          const hex = Array.from(new Uint8Array(signature), (byte) =>
            byte.toString(16).padStart(2, "0"),
          ).join("");
          return expires + "." + hex;
        }),
      );
    },
    async speak(input, user, signal) {
      const { text, voiceGrant } = input;
      const error = (status, message) =>
        Response.json({ error: message }, { status });
      const match =
        typeof voiceGrant === "string" &&
        /^(\d{13})\.([0-9a-f]{64})$/.exec(voiceGrant);
      if (
        typeof text !== "string" ||
        !text.trim() ||
        text.length > 550 ||
        !match ||
        Number(match[1]) <= Date.now()
      )
        return error(400, "This narration has expired or is invalid.");
      const signature = Uint8Array.from(match[2].match(/../g), (pair) =>
        Number.parseInt(pair, 16),
      );
      if (
        !(await crypto.subtle.verify(
          "HMAC",
          await key,
          signature,
          message(user, text, match[1]),
        ))
      )
        return error(403, "This narration is unavailable.");
      try {
        const url =
          "https://api.elevenlabs.io/v1/text-to-speech/" +
          encodeURIComponent(voice) +
          "?output_format=mp3_44100_64";
        const response = await fetchUpstream(url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "audio/mpeg",
            "xi-api-key": apiKey,
          },
          signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
          body: JSON.stringify({ text, model_id: "eleven_flash_v2_5" }),
        });
        if (!response.ok || !response.body)
          return error(502, "Lily’s voice is unavailable.");
        return new Response(response.body, {
          headers: { "content-type": "audio/mpeg" },
        });
      } catch {
        return error(502, "Lily’s voice is unavailable.");
      }
    },
  };
}
