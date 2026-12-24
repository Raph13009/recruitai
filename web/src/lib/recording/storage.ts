import "server-only";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { dataFile } from "@/lib/data-dir";
import type { InterviewRecording } from "@/lib/db/types";
import { env } from "@/lib/env";

export interface StoredObject {
  key: string;
  size: number;
  modified: Date;
}

/** Private storage for the interview videos and the CVs. */
export interface ReplayStorage {
  uploadUrl(key: string, contentType: string, seconds: number): Promise<string>;
  playbackUrl(key: string, seconds: number): Promise<string>;
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<Uint8Array>;
  list(prefix: string): Promise<StoredObject[]>;
  /** Tries every key, then throws if one of them could not be deleted. A missing file is not an error. */
  remove(keys: string[]): Promise<void>;
}

export const VIDEOS_PREFIX = "interviews/";

export const recordingPrefix = (r: Pick<InterviewRecording, "agency_id" | "session_id" | "id">) =>
  `${VIDEOS_PREFIX}${r.agency_id}/${r.session_id}/${r.id}/`;

export const pieceKey = (r: Pick<InterviewRecording, "agency_id" | "session_id" | "id">, index: number) =>
  `${recordingPrefix(r)}parts/${String(index).padStart(4, "0")}`;

export const videoKey = (r: Pick<InterviewRecording, "agency_id" | "session_id" | "id" | "mime_type">) =>
  `${recordingPrefix(r)}video.${r.mime_type === "video/mp4" ? "mp4" : "webm"}`;

/** Apart from the videos, whose cleanup and expiry never apply here. */
export const CVS_PREFIX = "cvs/";

export const candidateFilesPrefix = (agencyId: string, candidateId: string) => `${CVS_PREFIX}${agencyId}/${candidateId}/`;

/** True when the storage answered that this file does not exist. */
export function isMissingFile(err: unknown): boolean {
  const { name, code } = (err ?? {}) as { name?: string; code?: string };
  return name === "NoSuchKey" || name === "NotFound" || code === "ENOENT";
}

const DELETES_AT_ONCE = 20;

async function removeEach(keys: string[], removeOne: (key: string) => Promise<unknown>): Promise<void> {
  const errors: unknown[] = [];
  for (let i = 0; i < keys.length; i += DELETES_AT_ONCE) {
    const results = await Promise.allSettled(keys.slice(i, i + DELETES_AT_ONCE).map(removeOne));
    for (const r of results) if (r.status === "rejected") errors.push(r.reason);
  }
  if (errors.length) throw new Error(`${errors.length} file(s) could not be deleted`, { cause: errors[0] });
}

type S3Settings = NonNullable<ReturnType<typeof env.replayStorage>>;

function s3Storage(settings: S3Settings): ReplayStorage {
  const { bucket: Bucket } = settings;
  const client = new S3Client({
    endpoint: settings.endpoint,
    region: settings.region,
    credentials: { accessKeyId: settings.accessKeyId, secretAccessKey: settings.secretAccessKey },
    forcePathStyle: true,
    // Several S3-compatible providers reject the checksum headers that the SDK adds by default.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });

  return {
    uploadUrl: (Key, ContentType, expiresIn) =>
      getSignedUrl(client, new PutObjectCommand({ Bucket, Key, ContentType }), { expiresIn }),
    playbackUrl: (Key, expiresIn) => getSignedUrl(client, new GetObjectCommand({ Bucket, Key }), { expiresIn }),
    async put(Key, Body, ContentType) {
      await client.send(new PutObjectCommand({ Bucket, Key, Body, ContentType }));
    },
    async get(Key) {
      const { Body } = await client.send(new GetObjectCommand({ Bucket, Key }));
      if (!Body) throw new Error(`Empty file: ${Key}`);
      return Body.transformToByteArray();
    },
    async list(Prefix) {
      const all: StoredObject[] = [];
      let ContinuationToken: string | undefined;
      do {
        const page = await client.send(new ListObjectsV2Command({ Bucket, Prefix, ContinuationToken }));
        for (const o of page.Contents ?? []) {
          if (o.Key) all.push({ key: o.Key, size: o.Size ?? 0, modified: o.LastModified ?? new Date() });
        }
        ContinuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (ContinuationToken);
      return all;
    },
    remove: (keys) => removeEach(keys, (Key) => client.send(new DeleteObjectCommand({ Bucket, Key }))),
  };
}

const SAFE_KEY = /^(interviews\/[\w-]+\/[\w-]+\/[\w-]+\/(parts\/\d{4}|video\.(mp4|webm))|cvs\/[\w-]+\/[\w-]+\/[\w-]+\.pdf)$/;

function localPath(key: string): string {
  if (!SAFE_KEY.test(key)) throw new Error("Invalid file path");
  return dataFile(key);
}

const localStorage: ReplayStorage = {
  uploadUrl: async (key) => `/api/recordings/local/${key}`,
  playbackUrl: async (key) => `/api/recordings/local/${key}`,
  async put(key, bytes) {
    const file = localPath(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes);
  },
  get: async (key) => new Uint8Array(await readFile(localPath(key))),
  async list(prefix) {
    const folder = `${prefix.split("/")[0]}/`;
    const root = dataFile(folder);
    const names = await readdir(root, { recursive: true }).catch((e: NodeJS.ErrnoException) => {
      if (e.code === "ENOENT") return [];
      throw e;
    });
    const keys = names
      .map((name) => folder + name.split(path.sep).join("/"))
      .filter((key) => key.startsWith(prefix) && SAFE_KEY.test(key))
      .sort();
    return Promise.all(
      keys.map(async (key) => {
        const info = await stat(localPath(key));
        return { key, size: info.size, modified: info.mtime };
      }),
    );
  },
  remove: (keys) => removeEach(keys, async (key) => rm(localPath(key), { force: true })),
};

let cached: { id: string; storage: ReplayStorage } | null = null;

/** S3 when configured, a local folder outside production, otherwise null: no recording. */
export function replayStorage(): ReplayStorage | null {
  const settings = env.replayStorage();
  if (!settings) return env.isProduction() ? null : localStorage;
  const id = JSON.stringify(settings);
  if (cached?.id !== id) cached = { id, storage: s3Storage(settings) };
  return cached.storage;
}
