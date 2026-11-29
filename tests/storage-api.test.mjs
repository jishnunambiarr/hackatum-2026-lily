// Storage API checks against a local Supabase stack with the roles migration.
// Skipped unless LILY_SUPABASE_TEST_URL, LILY_SUPABASE_TEST_PUBLISHABLE_KEY and
// LILY_SUPABASE_TEST_SECRET_KEY point at a disposable project, for example the
// values `supabase start` prints. Never point it at production.
import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";

const url = process.env.LILY_SUPABASE_TEST_URL;
const publishable = process.env.LILY_SUPABASE_TEST_PUBLISHABLE_KEY;
const secret = process.env.LILY_SUPABASE_TEST_SECRET_KEY;
const skip =
  !(url && publishable && secret) && "no local Supabase stack configured";
const MiB = 1024 * 1024;
const options = { auth: { persistSession: false } };

async function professor() {
  const admin = createClient(url, secret, options);
  const email = `storage-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;
  const created = await admin.auth.admin.createUser({
    email,
    password: "synthetic-password",
    email_confirm: true,
  });
  assert.ifError(created.error);
  const client = createClient(url, publishable, options);
  assert.ifError(
    (
      await client.auth.signInWithPassword({
        email,
        password: "synthetic-password",
      })
    ).error,
  );
  assert.equal(
    (await client.rpc("choose_role", { requested: "professor" })).data,
    "professor",
  );
  return { client, admin, id: created.data.user.id };
}

test(
  "Storage refuses oversized draft files and drafts reserve the bucket caps up front",
  { skip },
  async (t) => {
    const { client, admin, id } = await professor();
    t.after(() => admin.auth.admin.deleteUser(id));
    const { data: draft, error } = await client
      .from("lectures")
      .insert({
        title: "Draft",
        video_type: "video/webm",
        video_bytes: 1000,
        transcript_bytes: 100,
      })
      .select()
      .single();
    assert.ifError(error);

    const captions = await client.storage
      .from("lecture-captions")
      .upload(
        draft.transcript_path,
        new Blob([new Uint8Array(MiB + 1)], { type: "text/vtt" }),
      );
    assert.ok(
      captions.error,
      "a caption over 1 MiB is refused while uploading",
    );

    const video = await client.storage
      .from("lectures")
      .upload(
        draft.video_path,
        new Blob([new Uint8Array(200 * MiB + 1)], { type: "video/webm" }),
      );
    assert.ok(video.error, "a video over 200 MiB is refused while uploading");

    const before = (await client.rpc("lecture_storage_usage")).data[0].used;
    const larger = await client.storage
      .from("lectures")
      .upload(
        draft.video_path,
        new Blob([new Uint8Array(2 * MiB)], { type: "video/webm" }),
      );
    assert.ifError(larger.error);
    const after = (await client.rpc("lecture_storage_usage")).data[0].used;
    assert.equal(
      after,
      before,
      "the draft already reserved the bucket caps, so uploading changes nothing",
    );

    const publish = await client.rpc("publish_lecture", { lecture: draft.id });
    assert.match(
      publish.error?.message ?? "",
      /does not match the declared file/,
    );

    await client.storage.from("lectures").remove([draft.video_path]);
    assert.ifError(
      (await client.from("lectures").delete().eq("id", draft.id)).error,
    );
  },
);
