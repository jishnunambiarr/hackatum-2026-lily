// Runs ingestion for a published lecture: saves slide text, then asks the
// ingest function for the transcript and slide timeline. Safe to run again.
import { readSlides } from "./slides.js";

async function saveSlides(client, lecture) {
  if (!lecture.slides_path) return;
  const saved = await client
    .from("lecture_slides")
    .select("page")
    .eq("lecture_id", lecture.id)
    .limit(1);
  if (saved.error) throw new Error("Could not read the slides. Try again.");
  if (saved.data.length) return;
  const file = await client.storage
    .from("lecture-slides")
    .download(lecture.slides_path);
  if (file.error) throw new Error("Could not load the slides. Try again.");
  const rows = (await readSlides(file.data)).map((slide) => ({
    ...slide,
    lecture_id: lecture.id,
  }));
  const { error } = await client.from("lecture_slides").insert(rows);
  if (error) throw new Error("Could not save the slide text. Try again.");
}

export async function processLecture(client, id, say = () => {}) {
  const { data: lecture, error } = await client
    .from("lectures")
    .select("id,slides_path")
    .eq("id", id)
    .single();
  if (error) throw new Error("Could not find the lecture.");
  say("Reading the slides…");
  await saveSlides(client, lecture);
  say("Generating the transcript and matching slides…");
  const result = await client.functions.invoke("ingest", {
    body: { lectureId: id },
  });
  if (result.error) {
    const detail = await result.error.context?.json?.().catch(() => null);
    throw new Error(detail?.error ?? "Could not generate the transcript.");
  }
  return result.data;
}
