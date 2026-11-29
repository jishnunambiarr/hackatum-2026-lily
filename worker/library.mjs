import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import {
  mkdir,
  mkdtemp,
  open,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";

const maxBytes = 512 * 1024 * 1024;
const formats = ["video/webm", "video/mp4"];
export const lectureId = /^[a-f0-9-]{36}$/;

export async function listLectures(root) {
  await mkdir(root, { recursive: true });
  const entries = await readdir(root, { withFileTypes: true });
  const lectures = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory() && lectureId.test(entry.name))
      .map((entry) =>
        readFile(join(root, entry.name, "info.json"), "utf8").then(JSON.parse),
      ),
  );
  return lectures.sort((a, b) => b.created.localeCompare(a.created));
}

export async function lectureInfo(root, id) {
  if (!lectureId.test(id)) return null;
  try {
    return JSON.parse(await readFile(join(root, id, "info.json"), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

export async function uploadLecture(req, root) {
  const type = req.headers["content-type"];
  if (!formats.includes(type))
    return Response.json(
      { error: "Choose an MP4 or WebM video." },
      { status: 415 },
    );
  let title;
  try {
    title = decodeURIComponent(req.headers["x-lecture-name"] ?? "").trim();
  } catch {
    return Response.json({ error: "Invalid lecture name." }, { status: 400 });
  }
  if (!title || title.length > 200)
    return Response.json(
      { error: "Choose a video with a shorter filename." },
      { status: 400 },
    );
  const tooLarge = () =>
    Response.json(
      { error: "Choose a lecture under 512 MiB." },
      { status: 413 },
    );
  if (Number(req.headers["content-length"]) > maxBytes) return tooLarge();

  await mkdir(root, { recursive: true });
  const temporary = await mkdtemp(join(root, ".upload-"));
  try {
    const file = await open(join(temporary, "video"), "wx+");
    let size = 0;
    try {
      for await (const chunk of req) {
        size += chunk.length;
        if (size > maxBytes) return tooLarge();
        await file.writeFile(chunk);
      }
      if (!size || !req.complete)
        return Response.json(
          { error: "Empty or incomplete lecture." },
          { status: 400 },
        );
      const header = Buffer.alloc(12);
      await file.read(header, 0, header.length, 0);
      const matches =
        type === "video/webm"
          ? header.readUInt32BE() === 0x1a45dfa3
          : header.toString("ascii", 4, 8) === "ftyp";
      if (!matches)
        return Response.json(
          { error: "The file does not match its video format." },
          { status: 415 },
        );
    } finally {
      await file.close();
    }
    const info = {
      id: randomUUID(),
      title,
      type,
      created: new Date().toISOString(),
    };
    await writeFile(join(temporary, "info.json"), JSON.stringify(info));
    await rename(temporary, join(root, info.id));
    return Response.json(info, { status: 201 });
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

export async function streamLecture(req, res, root, id) {
  const directory = join(root, id);
  let info;
  try {
    info = JSON.parse(await readFile(join(directory, "info.json"), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") {
      res.writeHead(404).end();
      return;
    }
    throw error;
  }
  const path = join(directory, "video");
  const { size } = await stat(path);
  let start = 0,
    end = size - 1;
  const range = req.headers.range;
  if (range !== undefined) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match && (match[1] || match[2])) {
      start = match[1]
        ? Number(match[1])
        : Math.max(0, size - Number(match[2]));
      if (match[1] && match[2]) end = Math.min(end, Number(match[2]));
    } else start = size;
    if (start > end) {
      res.writeHead(416, { "content-range": `bytes */${size}` }).end();
      return;
    }
    res.setHeader("content-range", `bytes ${start}-${end}/${size}`);
  }
  res.writeHead(range ? 206 : 200, {
    "content-type": info.type,
    "content-length": end - start + 1,
    "accept-ranges": "bytes",
  });
  if (req.method === "HEAD") res.end();
  else await pipeline(createReadStream(path, { start, end }), res);
}
