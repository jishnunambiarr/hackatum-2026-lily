// In-memory stand-in for the Supabase Auth, REST and Storage endpoints the
// studio calls. It mirrors the migration's rules closely enough to exercise the
// browser; supabase/tests/database covers the real policies.
export const supabaseUrl = "https://lily-test.supabase.co";
const MiB = 1024 * 1024;
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-expose-headers": "*",
};

function multipartFile(request) {
  const type = request.headers()["content-type"] ?? "";
  const boundary = /boundary=(.+)$/.exec(type)?.[1];
  const body = request.postDataBuffer();
  if (!boundary) return { bytes: body, type: type.split(";")[0] };
  const delimiter = Buffer.from("--" + boundary);
  let start = body.indexOf(delimiter);
  while (start >= 0) {
    const next = body.indexOf(delimiter, start + delimiter.length);
    if (next < 0) break;
    const part = body.subarray(start + delimiter.length + 2, next - 2);
    const split = part.indexOf("\r\n\r\n");
    const headers = part.subarray(0, split).toString();
    if (/filename=/.test(headers))
      return {
        bytes: Buffer.from(part.subarray(split + 4)),
        type: /content-type:\s*([^\r\n;]+)/i.exec(headers)?.[1] ?? "",
      };
    start = next;
  }
  return { bytes: Buffer.alloc(0), type: "" };
}

export async function fakeSupabase(page, { users, usedBytes = 0 }) {
  const state = {
    users: users.map((user, i) => ({
      id: "00000000-0000-4000-8000-" + String(i + 1).padStart(12, "0"),
      ...user,
    })),
    lectures: [],
    objects: new Map(),
    cues: new Map(),
    // Buckets whose next remove() call fails, to exercise retries.
    failRemovals: new Set(),
    calls: [],
  };
  const byToken = (request) => {
    const token = request.headers().authorization?.replace("Bearer ", "");
    return state.users.find((user) => "token-" + user.id === token);
  };
  const visible = (user, lecture) =>
    (lecture.published_at && user?.role) ||
    lecture.owner === user?.id ||
    user?.role === "admin";
  // Drafts reserve the bucket caps, like the migration.
  const used = () =>
    usedBytes +
    state.lectures.reduce(
      (sum, l) =>
        sum +
        (l.published_at
          ? l.video_bytes + (l.transcript_bytes ?? 0) + (l.slides_bytes ?? 0)
          : 200 * MiB +
            (l.slides_bytes ? 50 * MiB : 0) +
            (l.transcript_bytes ? MiB : 0)),
      0,
    );

  await page.route(supabaseUrl + "/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    const user = byToken(request);
    const single = (request.headers().accept ?? "").includes("pgrst.object");
    const reply = (status, json) =>
      route.fulfill({ status, headers: cors, json });
    const rows = (status, list) => reply(status, single ? list[0] : list);
    const fail = (status, message, code = "P0001") =>
      reply(status, { code, message, details: null, hint: null });
    if (method === "OPTIONS")
      return route.fulfill({ status: 204, headers: cors });
    state.calls.push(method + " " + path);

    if (path === "/auth/v1/token") {
      const { email, password } = request.postDataJSON();
      const match = state.users.find(
        (u) => u.email === email && u.password === password,
      );
      if (!match)
        return reply(400, {
          code: "invalid_credentials",
          message: "Invalid login credentials",
        });
      return reply(200, {
        user: { id: match.id, email, aud: "authenticated" },
        access_token: "token-" + match.id,
        refresh_token: "refresh-" + match.id,
        token_type: "bearer",
        expires_in: 3600,
      });
    }
    if (path === "/auth/v1/logout")
      return route.fulfill({ status: 204, headers: cors });
    if (!user) return fail(401, "JWT required", "PGRST301");

    if (path === "/rest/v1/profiles") {
      const id = url.searchParams.get("id")?.replace("eq.", "");
      const list = state.users
        .filter((u) => (id ? u.id === id : true))
        .filter((u) => u.id === user.id || user.role === "admin")
        .map(({ id, email, role }) => ({ id, email, role: role ?? null }));
      return rows(200, list);
    }
    if (path === "/rest/v1/rpc/choose_role") {
      const { requested } = request.postDataJSON();
      if (!["student", "professor"].includes(requested))
        return fail(400, "Choose student or professor.");
      if (user.role)
        return fail(
          400,
          "Your role is already set. Ask an admin to change it.",
        );
      user.role = requested;
      return reply(200, requested);
    }
    if (path === "/rest/v1/rpc/set_user_role") {
      const { target, new_role } = request.postDataJSON();
      if (user.role !== "admin")
        return fail(400, "Only admins can change roles.");
      if (target === user.id)
        return fail(400, "Admins cannot change their own role.");
      const changed = state.users.find((u) => u.id === target);
      changed.role = new_role;
      return reply(200, {
        id: changed.id,
        email: changed.email,
        role: new_role,
      });
    }
    if (path === "/rest/v1/rpc/lecture_storage_usage")
      return reply(
        200,
        ["professor", "admin"].includes(user.role)
          ? [{ used: used(), budget: 900 * MiB }]
          : [],
      );
    if (path === "/rest/v1/rpc/publish_lecture") {
      const { lecture } = request.postDataJSON();
      const item = state.lectures.find(
        (l) => l.id === lecture && l.owner === user.id && !l.published_at,
      );
      if (!item) return fail(400, "Lecture draft not found.");
      const video = state.objects.get(item.video_path);
      if (
        video?.bytes.length !== item.video_bytes ||
        video.type !== item.video_type
      )
        return fail(
          400,
          "The uploaded video does not match the declared file. Upload it again.",
        );
      const captions =
        item.transcript_path && state.objects.get(item.transcript_path);
      if (
        item.transcript_path &&
        (captions?.bytes.length !== item.transcript_bytes ||
          captions.type !== "text/vtt")
      )
        return fail(
          400,
          "The uploaded transcript does not match the declared file. Upload it again.",
        );
      item.published_at = new Date().toISOString();
      return reply(200, item);
    }
    if (path === "/functions/v1/ingest") {
      const { lectureId } = request.postDataJSON();
      const item = state.lectures.find((l) => l.id === lectureId);
      item.lecture_ingestions = { status: "ready", error: null };
      state.cues.set(lectureId, [
        { start_sec: 0, end_sec: 1, body: "Vectors have direction" },
        { start_sec: 1, end_sec: 2, body: "and length" },
      ]);
      return reply(200, { status: "ready" });
    }
    if (path === "/rest/v1/lecture_cues")
      return reply(
        200,
        state.cues.get(
          url.searchParams.get("lecture_id")?.replace("eq.", ""),
        ) ?? [],
      );
    if (path === "/rest/v1/lectures") {
      const id = url.searchParams.get("id")?.replace("eq.", "");
      const owner = url.searchParams.get("owner")?.replace("eq.", "");
      if (method === "GET") {
        const list = state.lectures
          .filter((l) => visible(user, l))
          .filter((l) => (id ? l.id === id : true))
          .filter((l) => (owner ? l.owner === owner : true))
          .filter((l) =>
            url.searchParams.get("published_at") === "not.is.null"
              ? l.published_at
              : true,
          );
        return rows(200, list);
      }
      if (method === "POST") {
        if (!["professor", "admin"].includes(user.role))
          return fail(
            403,
            'new row violates row-level security policy for table "lectures"',
            "42501",
          );
        const input = request.postDataJSON();
        if (
          !["video/mp4", "video/webm"].includes(input.video_type) ||
          input.video_bytes > 200 * MiB ||
          (input.slides_bytes ?? 0) > 50 * MiB ||
          (input.transcript_bytes ?? 0) > MiB
        )
          return fail(400, "violates check constraint", "23514");
        if (
          used() +
            (input.slides_bytes ? 50 * MiB : 0) +
            200 * MiB +
            (input.transcript_bytes ? MiB : 0) >
          900 * MiB
        )
          return fail(
            400,
            "The lecture library is full. Delete a lecture to make room.",
          );
        const lectureId =
          "00000000-0000-4000-9000-" +
          String(state.lectures.length + 1).padStart(12, "0");
        const lecture = {
          id: lectureId,
          owner: user.id,
          title: input.title,
          video_type: input.video_type,
          video_bytes: input.video_bytes,
          transcript_bytes: input.transcript_bytes,
          video_path: `${lectureId}/video.${input.video_type === "video/mp4" ? "mp4" : "webm"}`,
          transcript_path: input.transcript_bytes
            ? lectureId + "/captions.vtt"
            : null,
          published_at: null,
          created_at: new Date().toISOString(),
        };
        state.lectures.unshift(lecture);
        return rows(201, [lecture]);
      }
      if (method === "DELETE") {
        const removed = state.lectures.filter(
          (l) => l.id === id && (l.owner === user.id || user.role === "admin"),
        );
        state.lectures = state.lectures.filter((l) => !removed.includes(l));
        return reply(200, removed);
      }
    }

    const storage =
      /^\/storage\/v1\/object\/(sign\/)?(lectures|lecture-captions|lecture-slides)\/?(.*)$/.exec(
        path,
      );
    if (storage) {
      const [, sign, bucket, objectPath] = storage;
      // Like the migration, a file only belongs to a lecture in its own bucket.
      const lecture = state.lectures.find((l) =>
        bucket === "lectures"
          ? l.video_path === objectPath
          : l.transcript_path === objectPath,
      );
      if (method === "DELETE") {
        if (state.failRemovals.delete(bucket))
          return fail(500, "Storage is unavailable", "500");
        const { prefixes } = request.postDataJSON();
        const removed = prefixes.filter((p) => state.objects.delete(p));
        return reply(
          200,
          removed.map((name) => ({ name })),
        );
      }
      if (sign && method === "POST") {
        if (!lecture || !visible(user, lecture))
          return fail(400, "Object not found", "404");
        return reply(200, {
          signedURL: `/object/sign/${bucket}/${objectPath}?token=signed`,
        });
      }
      if (method === "POST") {
        if (
          !lecture ||
          lecture.owner !== user.id ||
          lecture.published_at ||
          state.objects.has(objectPath)
        )
          return fail(403, "new row violates row-level security policy", "403");
        state.objects.set(objectPath, multipartFile(request));
        return reply(200, { Id: objectPath, Key: bucket + "/" + objectPath });
      }
      if (method === "GET") {
        if (!lecture || !visible(user, lecture))
          return fail(400, "Object not found", "404");
        const object = state.objects.get(objectPath);
        return route.fulfill({
          headers: { ...cors, "content-type": object.type },
          body: object.bytes,
        });
      }
    }
    return fail(404, "Unexpected fake Supabase route: " + method + " " + path);
  });

  // Signed URLs are fetched by the <video> element without an auth header.
  await page.route(
    supabaseUrl + "/storage/v1/object/sign/**",
    async (route) => {
      const objectPath = new URL(route.request().url()).pathname.replace(
        /^\/storage\/v1\/object\/sign\/[^/]+\//,
        "",
      );
      if (route.request().method() !== "GET") return route.fallback();
      const object = state.objects.get(objectPath);
      if (!object) return route.fulfill({ status: 404, headers: cors });
      return route.fulfill({
        headers: { ...cors, "content-type": object.type },
        body: object.bytes,
      });
    },
  );
  return state;
}

export async function signIn(page, email, password = "synthetic-password") {
  if (!(await page.getByLabel("Email", { exact: true }).isVisible()))
    await page.getByRole("button", { name: "Account", exact: true }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}
