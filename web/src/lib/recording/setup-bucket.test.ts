import { execFile } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";

it("asks the provider to delete the old videos, never the CVs", async () => {
  let lifecycle = "";
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    if (req.url?.includes("lifecycle")) lifecycle = body;
    res.end();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as { port: number };
  const web = path.join(__dirname, "../../..");
  await promisify(execFile)("node", [path.join(web, "scripts/setup-replay-bucket.mjs"), "https://app.example.test"], {
    cwd: web,
    env: {
      ...process.env, REPLAY_S3_ENDPOINT: `http://127.0.0.1:${port}`, REPLAY_S3_REGION: "gra", REPLAY_S3_BUCKET: "b",
      REPLAY_S3_ACCESS_KEY_ID: "k", REPLAY_S3_SECRET_ACCESS_KEY: "s",
    },
  }).finally(() => server.close());
  expect(lifecycle.match(/<Rule>/g)).toHaveLength(1);
  expect(lifecycle).toContain("<Prefix>interviews/</Prefix>");
  expect(lifecycle).toContain("<Days>61</Days>");
});
