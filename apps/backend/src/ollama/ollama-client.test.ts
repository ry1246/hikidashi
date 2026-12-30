import { describe, expect, it, vi } from "vitest";
import { UpstreamTimeoutError, UpstreamUnavailableError } from "../errors.js";
import { OllamaClient, type OllamaClientOptions } from "./ollama-client.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function createClient(
  fetchFn: typeof fetch,
  overrides: Partial<OllamaClientOptions> = {},
): OllamaClient {
  return new OllamaClient({
    baseUrl: "http://ollama.test:11434/",
    embeddingModel: "sample-embed",
    generationModel: "sample-gen",
    embedTimeoutMs: 1000,
    generateTimeoutMs: 1000,
    pingTimeoutMs: 1000,
    fetch: fetchFn,
    ...overrides,
  });
}

// signal が abort されるまで待ち続ける Fake
const hangingFetch: typeof fetch = (_input, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
  });

describe("OllamaClient.embed", () => {
  it("posts inputs to /api/embed and returns embeddings", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      jsonResponse({ embeddings: [[0.1, 0.2], [0.3, 0.4]] }),
    );
    const client = createClient(fetchFn);

    const result = await client.embed(["a", "b"]);

    expect(result).toEqual([[0.1, 0.2], [0.3, 0.4]]);
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe("http://ollama.test:11434/api/embed");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({
      model: "sample-embed",
      input: ["a", "b"],
    });
  });

  it("returns an empty array without calling Ollama for empty input", async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const client = createClient(fetchFn);

    expect(await client.embed([])).toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("fails when the number of embeddings differs from the inputs", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => jsonResponse({ embeddings: [[0.1]] }));
    const client = createClient(fetchFn);

    await expect(client.embed(["a", "b"])).rejects.toBeInstanceOf(UpstreamUnavailableError);
  });

  it("fails on an unexpected response shape", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => jsonResponse({ nope: true }));
    const client = createClient(fetchFn);

    await expect(client.embed(["a"])).rejects.toBeInstanceOf(UpstreamUnavailableError);
  });
});

describe("OllamaClient.generate", () => {
  it("posts messages to /api/chat with stream false and returns the content", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      jsonResponse({ message: { role: "assistant", content: "O(log n)" } }),
    );
    const client = createClient(fetchFn);

    const result = await client.generate([{ role: "user", content: "hi" }]);

    expect(result).toEqual({ content: "O(log n)" });
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe("http://ollama.test:11434/api/chat");
    expect(JSON.parse(init?.body as string)).toEqual({
      model: "sample-gen",
      messages: [{ role: "user", content: "hi" }],
      stream: false,
    });
  });
});

describe("OllamaClient.ping", () => {
  it("resolves when /api/tags responds", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => jsonResponse({ models: [] }));
    const client = createClient(fetchFn);

    await expect(client.ping()).resolves.toBeUndefined();
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe("http://ollama.test:11434/api/tags");
    expect(init?.method).toBe("GET");
  });
});

describe("OllamaClient errors", () => {
  it("maps a connection failure to UpstreamUnavailableError", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => {
      throw new TypeError("fetch failed");
    });
    const client = createClient(fetchFn);

    await expect(client.ping()).rejects.toBeInstanceOf(UpstreamUnavailableError);
  });

  it("maps an HTTP 500 to UpstreamUnavailableError", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => jsonResponse({ error: "boom" }, 500));
    const client = createClient(fetchFn);

    await expect(client.generate([{ role: "user", content: "hi" }])).rejects.toBeInstanceOf(
      UpstreamUnavailableError,
    );
  });

  it("maps a timeout to UpstreamTimeoutError", async () => {
    const client = createClient(hangingFetch, { pingTimeoutMs: 10 });

    await expect(client.ping()).rejects.toBeInstanceOf(UpstreamTimeoutError);
  });

  it("rethrows the caller's abort without converting it", async () => {
    const client = createClient(hangingFetch);
    const controller = new AbortController();

    const promise = client.ping({ signal: controller.signal });
    controller.abort();

    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
  });
});
