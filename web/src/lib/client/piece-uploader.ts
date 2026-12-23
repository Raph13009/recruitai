const RETRY_DELAYS_MS = [1_000, 2_000, 4_000];
const UPLOAD_TIMEOUT_MS = 60_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Uploads pieces in order to one-time links. A lost piece never stops the next ones. */
export class PieceUploader {
  private count = 0;
  private lost = false;
  private queue: Promise<void> = Promise.resolve();
  private readonly put: (url: string, body: Blob) => Promise<void>;

  constructor(
    private readonly urls: string[],
    contentType: string,
    put?: (url: string, body: Blob) => Promise<void>,
  ) {
    this.put = put ?? (async (url, body) => {
      const res = await fetch(url, {
        method: "PUT", body, headers: { "Content-Type": contentType }, signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`Envoi refusé (${res.status}).`);
    });
  }

  /** Queues a piece. Never throws. */
  add(piece: Blob): void {
    const url = this.urls[this.count++];
    if (!url) {
      this.lost = true;
      return;
    }
    this.queue = this.queue.then(() => this.send(url, piece));
  }

  /** Waits for the queue, up to the limit. */
  async settle(timeoutMs: number): Promise<{ complete: boolean }> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    });
    const sent = await Promise.race([this.queue.then(() => true as const), limit]);
    clearTimeout(timer);
    return { complete: sent && !this.lost };
  }

  private async send(url: string, piece: Blob): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.put(url, piece);
      } catch {
        if (attempt === RETRY_DELAYS_MS.length) {
          this.lost = true;
          return;
        }
        await sleep(RETRY_DELAYS_MS[attempt]);
      }
    }
  }
}
