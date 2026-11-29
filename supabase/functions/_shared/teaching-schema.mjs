const object = (properties) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const list = (items, minItems, maxItems) => ({
  type: "array",
  items,
  minItems,
  maxItems,
});
const values = (type, ...choices) => ({ type, enum: choices });
const text = { type: "string" };
const id = { type: "string", pattern: "^[a-zA-Z][a-zA-Z0-9_-]{0,31}$" };
const coordinate = { type: "number", minimum: 0, maximum: 1 };
const command = {
  anyOf: [
    object({ type: values("string", "node"), id, text }),
    object({ type: values("string", "arrow"), from: id, to: id, text }),
    object({ type: values("string", "highlight"), id }),
    object({ type: values("string", "updateText"), id, text }),
  ],
};
const mark = object({
  kind: values("string", "circle", "pointer", "underline"),
  x1: coordinate,
  y1: coordinate,
  x2: coordinate,
  y2: coordinate,
});

export const teachingResponseFormat = {
  type: "json_schema",
  json_schema: {
    name: "teaching_plan",
    strict: true,
    schema: object({
      version: values("integer", 1),
      steps: list(
        object({
          narration: text,
          commands: list(command, 0, 8),
          mark: { anyOf: [mark, { type: "null" }] },
        }),
        1,
        5,
      ),
      check: object({
        question: text,
        choices: list(text, 2, 2),
        answer: values("integer", 0, 1),
        hint: text,
      }),
    }),
  },
};

export const categories = [
  "explanation",
  "why",
  "how_to",
  "example",
  "definition",
  "prerequisite",
  "notation",
  "other",
];
export const assignmentResponseFormat = {
  ...teachingResponseFormat,
  json_schema: {
    ...teachingResponseFormat.json_schema,
    name: "worksheet_plan",
    schema: object({
      ...teachingResponseFormat.json_schema.schema.properties,
      usage: object({
        category: values("string", ...categories),
        helpLevel: values("string", "guiding_question", "feedback"),
      }),
    }),
  },
};
