export type Upstream = "ollama" | "qdrant" | "postgres";

// 接続失敗、HTTP エラー、想定外のレスポンス → 503
export class UpstreamUnavailableError extends Error {
  constructor(
    readonly upstream: Upstream,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "UpstreamUnavailableError";
  }
}

// タイムアウト → 504
export class UpstreamTimeoutError extends Error {
  constructor(
    readonly upstream: Upstream,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "UpstreamTimeoutError";
  }
}
