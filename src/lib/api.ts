import type {
  AnalysisMode,
  Citation,
  IndexProgress,
  IndexedRepoState,
  SearchMatch,
} from "../types.ts";

async function parseSseStream(
  response: Response,
  onEvent: (event: string, data: Record<string, unknown>) => void
): Promise<void> {
  if (!response.body) {
    throw new Error("Streaming response body is empty.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const processBlock = (block: string) => {
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length > 0) {
      try {
        const parsed = JSON.parse(dataLines.join("\n")) as Record<string, unknown>;
        onEvent(eventName, parsed);
      } catch {
        // Ignore malformed partial frame
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      const finalChunk = decoder.decode();
      if (finalChunk) buffer += finalChunk.replace(/\r\n/g, "\n");
      break;
    }
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");

    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() || "";

    for (const block of blocks) {
      processBlock(block);
    }
  }

  if (buffer.trim()) {
    processBlock(buffer);
  }
}

export async function indexRepositoryStream(
  url: string,
  force: boolean,
  onProgress: (progress: IndexProgress) => void
): Promise<IndexedRepoState> {
  const response = await fetch("/api/repo/index", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, force }),
  });

  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Indexing request failed (${response.status}).`);
  }

  let result: IndexedRepoState | null = null;
  let streamError: string | null = null;

  await parseSseStream(response, (event, data) => {
    if (event === "progress") {
      onProgress(data as unknown as IndexProgress);
    } else if (event === "done") {
      result = data as unknown as IndexedRepoState;
    } else if (event === "error") {
      streamError = typeof data.error === "string" ? data.error : "Failed to index repository.";
    }
  });

  if (streamError) {
    throw new Error(streamError);
  }
  if (!result) {
    throw new Error("Indexing ended without completing. Please try again.");
  }
  return result;
}

export async function fetchRepoFile(
  owner: string,
  repo: string,
  branch: string,
  filePath: string
): Promise<{ path: string; language: string; content: string; indexed: boolean }> {
  const params = new URLSearchParams({ owner, repo, branch, path: filePath });
  const response = await fetch(`/api/repo/file?${params.toString()}`);
  const data = (await response.json().catch(() => ({}))) as {
    path?: string;
    language?: string;
    content?: string;
    indexed?: boolean;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || "Unable to fetch file contents.");
  }
  return {
    path: data.path || filePath,
    language: data.language || "text",
    content: data.content || "",
    indexed: Boolean(data.indexed),
  };
}

export async function semanticSearch(
  repoKey: string,
  query: string,
  topK = 8
): Promise<{ matches: SearchMatch[]; retrievalMode: "vector" | "lexical" }> {
  const response = await fetch("/api/repo/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ repoKey, query, topK }),
  });
  const data = (await response.json().catch(() => ({}))) as {
    matches?: SearchMatch[];
    retrievalMode?: "vector" | "lexical";
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || "Semantic search failed.");
  }
  return {
    matches: data.matches || [],
    retrievalMode: data.retrievalMode || "lexical",
  };
}

export async function streamRepoChat(
  params: {
    repoKey: string;
    message: string;
    history: Array<{ role: "user" | "assistant"; content: string }>;
  },
  callbacks: {
    onCitations: (citations: Citation[], mode: "vector" | "lexical") => void;
    onDelta: (text: string) => void;
  },
  signal?: AbortSignal
): Promise<void> {
  const response = await fetch("/api/repo/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal,
  });

  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || "Chat request failed.");
  }

  let streamError: string | null = null;
  await parseSseStream(response, (event, data) => {
    if (event === "citations") {
      callbacks.onCitations(
        (data.citations as Citation[]) || [],
        (data.retrievalMode as "vector" | "lexical") || "lexical"
      );
    } else if (event === "delta" && typeof data.text === "string") {
      callbacks.onDelta(data.text);
    } else if (event === "error") {
      streamError = typeof data.error === "string" ? data.error : "AI response failed.";
    }
  });

  if (streamError) {
    throw new Error(streamError);
  }
}

export async function streamRepoAnalysis(
  params: {
    repoKey: string;
    mode: AnalysisMode;
    filePath?: string;
    fileContent?: string;
  },
  onDelta: (text: string) => void,
  signal?: AbortSignal
): Promise<void> {
  const response = await fetch("/api/repo/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal,
  });

  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || "Analysis request failed.");
  }

  let streamError: string | null = null;
  await parseSseStream(response, (event, data) => {
    if (event === "delta" && typeof data.text === "string") {
      onDelta(data.text);
    } else if (event === "error") {
      streamError = typeof data.error === "string" ? data.error : "Analysis failed.";
    }
  });

  if (streamError) {
    throw new Error(streamError);
  }
}
