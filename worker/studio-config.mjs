export function readSupabaseConfig(env) {
  const projectUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!projectUrl && !key) return null;
  const url = URL.canParse(projectUrl) ? new URL(projectUrl) : null;
  if (
    url?.protocol !== "https:" ||
    url.href !== url.origin + "/" ||
    !/^sb_publishable_[\w-]+$/.test(key ?? "")
  ) {
    throw new Error(
      "Set both the Supabase HTTPS project URL and publishable key.",
    );
  }
  return { url: url.origin, key };
}
