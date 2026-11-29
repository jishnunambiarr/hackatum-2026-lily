// Tools Lily may call when the context sent with a question is not enough.
// Every result stops at the student's position and has a fixed size limit.
import { clock } from "./timeline.mjs";

const maxResult = 4000;

const tool = (name, description, properties) => ({
  type: "function",
  function: {
    name,
    description,
    strict: true,
    parameters: {
      type: "object",
      properties,
      required: Object.keys(properties),
      additionalProperties: false,
    },
  },
});

export const lectureTools = [
  tool(
    "search_lecture",
    "Find where a topic or phrase came up earlier in this lecture. Use first when you do not know the time or slide.",
    { query: { type: "string" } },
  ),
  tool("get_slide", "Text of one slide and when it was on screen.", {
    page: { type: "integer" },
  }),
  tool(
    "get_transcript",
    "The exact words spoken between two times, in seconds from the start.",
    { from_sec: { type: "number" }, to_sec: { type: "number" } },
  ),
];

const cite = (segment, at = segment.start_sec) => ({
  atSec: at,
  label: clock(at),
  page: segment?.slide_page ?? null,
});

// Returns { text, citations }. Bad arguments produce a message, never an error.
export function runLectureTool(timeline, atSec, name, args) {
  const nothing = (text) => ({ text, citations: [] });
  const heard = (from, to) =>
    timeline
      .heardBetween(from, to, atSec)
      .map((cue) => `[${clock(cue.start_sec)}] ${cue.body}`)
      .join("\n");

  if (name === "search_lecture") {
    const hits = timeline.search(String(args?.query ?? ""), atSec);
    if (!hits.length)
      return nothing("Nothing shown so far matches. Say it has not come up.");
    return {
      text: hits
        .map(({ segment, quotes }) =>
          [
            `${clock(segment.start_sec)}-${clock(Math.min(segment.end_sec, atSec))}` +
              (segment.slide_page ? ` slide ${segment.slide_page}` : "") +
              `: ${segment.end_sec <= atSec ? (segment.title ?? "") : "(still being explained)"}`,
            segment.end_sec <= atSec ? (segment.summary ?? "") : "",
            ...quotes.map((cue) => `  [${clock(cue.start_sec)}] ${cue.body}`),
          ]
            .filter(Boolean)
            .join("\n"),
        )
        .join("\n")
        .slice(0, maxResult),
      citations: hits.map(({ segment, quotes }) =>
        cite(segment, quotes[0]?.start_sec),
      ),
    };
  }
  if (name === "get_slide") {
    const shown = timeline.segments.filter(
      (s) => s.slide_page === args?.page && s.start_sec <= atSec,
    );
    // Slides the lecturer has not reached stay hidden.
    if (!shown.length)
      return nothing("That slide has not been shown up to this point.");
    return {
      text: [
        `Slide ${args.page}: ${(timeline.pages.get(args.page) ?? "").slice(0, 2000)}`,
        "On screen: " +
          shown
            .map(
              (s) =>
                `${clock(s.start_sec)}-${clock(Math.min(s.end_sec, atSec))}`,
            )
            .join(", "),
      ].join("\n"),
      citations: [cite(shown[0])],
    };
  }
  if (name === "get_transcript") {
    const from = Math.max(0, Number(args?.from_sec));
    const to = Math.min(atSec, Number(args?.to_sec));
    if (!(from < to))
      return nothing(`Choose a range between 0 and ${Math.floor(atSec)}.`);
    const text = heard(from, to);
    if (!text) return nothing("No speech in that range.");
    const covered = timeline.segmentsBetween(from, to);
    return {
      text:
        text.length > maxResult
          ? text.slice(0, maxResult) +
            "\n(Cut off. Ask for a shorter range to read the rest.)"
          : text,
      citations: [cite(covered[0], from)],
    };
  }
  return nothing("Unknown tool.");
}
