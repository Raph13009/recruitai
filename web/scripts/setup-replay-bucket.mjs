// Prepares the private bucket that holds the interview videos and the CVs.
// Usage: node --env-file=.env.local scripts/setup-replay-bucket.mjs https://siveva.com [other origin...]
import { createHash } from "node:crypto";
import { PutBucketCorsCommand, PutBucketLifecycleConfigurationCommand, S3Client } from "@aws-sdk/client-s3";

const setting = (name) => {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`${name} is missing.`);
    process.exit(1);
  }
  return value;
};

const origins = process.argv.slice(2);
if (!origins.length || origins.some((o) => !/^https?:\/\/[^/]+$/.test(o))) {
  console.error("Give at least one origin, without a path. Example: https://siveva.com");
  process.exit(1);
}

const Bucket = setting("REPLAY_S3_BUCKET");
const client = new S3Client({
  endpoint: setting("REPLAY_S3_ENDPOINT"),
  region: setting("REPLAY_S3_REGION"),
  credentials: {
    accessKeyId: setting("REPLAY_S3_ACCESS_KEY_ID"),
    secretAccessKey: setting("REPLAY_S3_SECRET_ACCESS_KEY"),
  },
  forcePathStyle: true,
  requestChecksumCalculation: "WHEN_REQUIRED",
});

// S3-compatible providers want Content-MD5 on these two calls, where the SDK sends a CRC32.
client.middlewareStack.add(
  (next) => (args) => {
    args.request.headers["Content-MD5"] = createHash("md5").update(args.request.body ?? "").digest("base64");
    return next(args);
  },
  { step: "build", priority: "low" },
);

await client.send(
  new PutBucketCorsCommand({
    Bucket,
    CORSConfiguration: {
      CORSRules: [
        {
          AllowedOrigins: origins,
          AllowedMethods: ["PUT", "GET", "HEAD"],
          AllowedHeaders: ["content-type"],
          MaxAgeSeconds: 3600,
        },
      ],
    },
  }),
);
console.log(`CORS is set on ${Bucket} for ${origins.join(", ")}.`);

try {
  await client.send(
    new PutBucketLifecycleConfigurationCommand({
      Bucket,
      LifecycleConfiguration: {
        Rules: [
          // Only the videos: a CV lives as long as its candidate. This call replaces every earlier rule.
          { ID: "delete-interviews-after-61-days", Status: "Enabled", Filter: { Prefix: "interviews/" }, Expiration: { Days: 61 } },
        ],
      },
    }),
  );
  console.log("Videos are deleted by the provider after 61 days. CVs are not.");
} catch (error) {
  console.warn(`Warning: the provider refused the 61 day rule (${error.name}). Only the daily job deletes old videos.`);
}
