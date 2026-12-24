import { VIDEOS_PREFIX, replayStorage } from "@/lib/recording/storage";
import { env } from "@/lib/env";

type Context = { params: Promise<{ key: string[] }> };
const notFound = () => new Response("Not found", { status: 404 });

/** Stand-in for the S3 bucket in local development. It does not exist in production. */
const localStorage = () => (env.isProduction() || env.replayStorage() ? null : replayStorage());

/** The address of a file, or null: this route has no sign-in, so it only knows the videos. */
const videoFile = async (ctx: Context) => {
  const key = (await ctx.params).key.join("/");
  return key.startsWith(VIDEOS_PREFIX) ? key : null;
};

export async function PUT(req: Request, ctx: Context) {
  const storage = localStorage();
  const key = await videoFile(ctx);
  if (!storage || !key) return notFound();
  try {
    await storage.put(key, new Uint8Array(await req.arrayBuffer()), req.headers.get("content-type") ?? "");
  } catch {
    return notFound();
  }
  return new Response(null, { status: 200 });
}

export async function GET(req: Request, ctx: Context) {
  const storage = localStorage();
  const key = await videoFile(ctx);
  if (!storage || !key) return notFound();
  const bytes = await storage.get(key).catch(() => null);
  if (!bytes) return notFound();

  const headers: Record<string, string> = {
    "Content-Type": key.endsWith(".mp4") ? "video/mp4" : "video/webm",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
  };
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (!range) return new Response(new Uint8Array(bytes), { headers });

  const start = Number(range[1]);
  const end = Math.min(range[2] ? Number(range[2]) : bytes.length - 1, bytes.length - 1);
  if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${bytes.length}` } });
  return new Response(new Uint8Array(bytes.subarray(start, end + 1)), {
    status: 206,
    headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${bytes.length}` },
  });
}
