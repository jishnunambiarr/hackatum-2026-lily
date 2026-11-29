// One index over a lecture's segments, transcript cues and slides, shared by the
// player (browser) and the tutor (Edge Function). Rows stay sorted by start time,
// so every lookup is a binary search.

export function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    rest = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${rest}` : `${m}:${rest}`;
}

// Index of the last row starting at or before `sec`, or -1.
export function lastStartingBy(rows, sec) {
  let low = 0,
    high = rows.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (rows[middle].start_sec <= sec) low = middle + 1;
    else high = middle - 1;
  }
  return high;
}

const timed = (rows) =>
  rows
    .map((row) => ({
      ...row,
      start_sec: Number(row.start_sec),
      end_sec: Number(row.end_sec),
    }))
    .sort((a, b) => a.start_sec - b.start_sec);

const stopWords = new Set(
  "the and for with that this what when where why how did does about from they them was were are you can lecture slide said explain please tell again".split(
    " ",
  ),
);
const terms = (text) =>
  (text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter(
    (word) => !stopWords.has(word),
  );

export function createTimeline({ segments = [], cues = [], slides = [] }) {
  const parts = timed(segments);
  const lines = timed(cues);
  const pages = new Map(slides.map((s) => [s.page, s.body ?? ""]));

  // Cues overlapping [from, to).
  function cuesBetween(from, to) {
    let first = Math.max(0, lastStartingBy(lines, from));
    if (lines[first] && lines[first].end_sec <= from) first++;
    const result = [];
    for (let i = first; i < lines.length && lines[i].start_sec < to; i++)
      result.push(lines[i]);
    return result;
  }
  // Speech the student has fully heard by `until`. A cue still being spoken is
  // left out, since part of it comes after the pause.
  const heardBetween = (from, to, until) =>
    cuesBetween(from, Math.min(to, until)).filter(
      (cue) => cue.end_sec <= until,
    );
  const segmentsBetween = (from, to) =>
    parts.filter((s) => s.start_sec < to && s.end_sec > from);

  return {
    segments: parts,
    cues: lines,
    pages,
    duration: Math.max(parts.at(-1)?.end_sec ?? 0, lines.at(-1)?.end_sec ?? 0),
    segmentIndexAt: (sec) => lastStartingBy(parts, sec),
    cueIndexAt: (sec) => lastStartingBy(lines, sec),
    cuesBetween,
    heardBetween,
    segmentsBetween,
    // Segments that best match the words of a query, among those started by `until`.
    search(query, until = Infinity, limit = 4) {
      const wanted = [...new Set(terms(query))];
      if (!wanted.length) return [];
      return parts
        .filter((s) => s.start_sec <= until)
        .map((segment) => {
          const heard = heardBetween(segment.start_sec, segment.end_sec, until);
          // A running segment's title and summary may reveal what comes next.
          const done = segment.end_sec <= until;
          // Titles count most.
          const title = ((done && segment.title) || "").toLowerCase();
          const rest = [
            done ? segment.summary : "",
            pages.get(segment.slide_page),
            ...heard.map((cue) => cue.body),
          ]
            .join(" ")
            .toLowerCase();
          const score = wanted.reduce(
            (sum, word) =>
              sum +
              (title.includes(word) ? 3 : 0) +
              (rest.includes(word) ? 1 : 0),
            0,
          );
          const quotes = heard
            .filter((cue) =>
              wanted.some((word) => cue.body.toLowerCase().includes(word)),
            )
            .slice(0, 3);
          return { segment, score, quotes };
        })
        .filter((hit) => hit.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
    },
  };
}
