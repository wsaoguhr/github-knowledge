import { getGeminiClient, MODEL_EMBED } from "./gemini.ts";
import type { CommitSummary, DownloadedFile, RepoMetadata, TreeNode } from "./github.ts";

export interface CodeChunk {
  id: string;
  filePath: string;
  startLine: number;
  endLine: number;
  language: string;
  content: string;
  embedding?: number[];
  tf: Record<string, number>;
  norm: number;
}

export interface SearchMatch {
  id: string;
  filePath: string;
  startLine: number;
  endLine: number;
  language: string;
  content: string;
  score: number;
  retrievalMode: "vector" | "lexical";
}

export interface IndexedRepository {
  key: string;
  metadata: RepoMetadata;
  tree: TreeNode[];
  commits: CommitSummary[];
  files: DownloadedFile[];
  chunks: CodeChunk[];
  retrievalMode: "vector" | "lexical";
  indexedAt: string;
  embeddingDims: number;
}

const STOP_WORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "are", "was", "were",
  "have", "has", "had", "not", "but", "what", "when", "where", "which", "who",
  "how", "why", "can", "will", "would", "could", "should", "into", "about",
  "does", "use", "used", "using", "true", "false", "null", "undefined", "const",
  "let", "var", "return", "export", "import", "default", "function", "class",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok));
}

function buildTfVector(text: string): { tf: Record<string, number>; norm: number } {
  const counts: Record<string, number> = {};
  for (const tok of tokenize(text)) {
    counts[tok] = (counts[tok] || 0) + 1;
  }
  let sumSq = 0;
  for (const val of Object.values(counts)) {
    sumSq += val * val;
  }
  return { tf: counts, norm: Math.sqrt(sumSq) || 1 };
}

export function chunkFiles(files: DownloadedFile[]): CodeChunk[] {
  const chunks: CodeChunk[] = [];
  const LINES_PER_CHUNK = 110;
  const OVERLAP = 15;
  const MAX_CHUNK_CHARS = 3200;

  let seq = 0;
  for (const file of files) {
    const lines = file.content.split(/\r?\n/);
    if (lines.length === 0) continue;

    let start = 0;
    while (start < lines.length) {
      let end = Math.min(start + LINES_PER_CHUNK, lines.length);
      let sliceText = lines.slice(start, end).join("\n");

      while (sliceText.length > MAX_CHUNK_CHARS && end - start > 20) {
        end -= 15;
        sliceText = lines.slice(start, end).join("\n");
      }

      const trimmed = sliceText.trim();
      if (trimmed.length > 0) {
        const headerBoost = `${file.path}\n${sliceText}`;
        const { tf, norm } = buildTfVector(headerBoost);
        chunks.push({
          id: `c_${++seq}`,
          filePath: file.path,
          startLine: start + 1,
          endLine: end,
          language: file.language,
          content: sliceText.slice(0, MAX_CHUNK_CHARS),
          tf,
          norm,
        });
      }

      if (end >= lines.length) break;
      start = Math.max(end - OVERLAP, start + 1);
      if (chunks.length >= 120) return chunks;
    }
  }
  return chunks;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function lexicalSimilarity(queryTf: Record<string, number>, queryNorm: number, chunk: CodeChunk): number {
  let dot = 0;
  for (const [tok, qVal] of Object.entries(queryTf)) {
    if (chunk.tf[tok]) {
      dot += qVal * chunk.tf[tok];
    }
  }
  return dot / (queryNorm * chunk.norm);
}

export async function embedChunks(
  chunks: CodeChunk[]
): Promise<{ mode: "vector" | "lexical"; dims: number }> {
  if (chunks.length === 0) {
    return { mode: "lexical", dims: 0 };
  }

  try {
    const ai = getGeminiClient();
    const CONCURRENCY = 8;
    let cursor = 0;
    let dims = 0;
    let embeddedCount = 0;

    async function worker() {
      while (cursor < chunks.length) {
        const idx = cursor++;
        const chunk = chunks[idx];
        const text = `File: ${chunk.filePath} (lines ${chunk.startLine}-${chunk.endLine})\n${chunk.content.slice(0, 1800)}`;

        const response = await ai.models.embedContent({
          model: MODEL_EMBED,
          contents: text,
        });

        const values = response.embeddings?.[0]?.values;
        if (Array.isArray(values) && values.length > 0) {
          chunk.embedding = values;
          if (!dims) dims = values.length;
          embeddedCount++;
        }
      }
    }

    const workers = Array.from(
      { length: Math.min(CONCURRENCY, chunks.length) },
      () => worker()
    );
    await Promise.all(workers);

    if (embeddedCount < Math.ceil(chunks.length * 0.5) || dims === 0) {
      throw new Error("Insufficient vector embeddings returned.");
    }

    return { mode: "vector", dims };
  } catch (err) {
    console.warn("[RAG] Vector embedding unavailable, falling back to lexical index:", err instanceof Error ? err.message : err);
    return { mode: "lexical", dims: 0 };
  }
}

export async function searchRepository(
  index: IndexedRepository,
  query: string,
  topK = 8
): Promise<{ matches: SearchMatch[]; retrievalMode: "vector" | "lexical" }> {
  const cleanQuery = query.trim();
  if (!cleanQuery || index.chunks.length === 0) {
    return { matches: [], retrievalMode: index.retrievalMode };
  }

  const { tf: queryTf, norm: queryNorm } = buildTfVector(cleanQuery);
  const queryLower = cleanQuery.toLowerCase();

  let queryVector: number[] | null = null;
  let activeMode: "vector" | "lexical" = "lexical";

  if (index.retrievalMode === "vector") {
    try {
      const ai = getGeminiClient();
      const embedRes = await ai.models.embedContent({
        model: MODEL_EMBED,
        contents: cleanQuery,
      });
      const vec = embedRes.embeddings?.[0]?.values;
      if (Array.isArray(vec) && vec.length > 0) {
        queryVector = vec;
        activeMode = "vector";
      }
    } catch {
      activeMode = "lexical";
    }
  }

  const scored = index.chunks.map((chunk) => {
    let score = 0;
    if (queryVector && chunk.embedding) {
      const vecScore = cosineSimilarity(queryVector, chunk.embedding);
      const lexScore = lexicalSimilarity(queryTf, queryNorm, chunk);
      // Blend real cosine similarity with a small path/token precision boost
      const pathBonus = chunk.filePath.toLowerCase().includes(queryLower) ? 0.08 : 0;
      score = Math.min(0.99, Math.max(0, vecScore * 0.88 + lexScore * 0.12 + pathBonus));
    } else {
      const lexScore = lexicalSimilarity(queryTf, queryNorm, chunk);
      const pathBonus = chunk.filePath.toLowerCase().includes(queryLower) ? 0.18 : 0;
      score = Math.min(0.99, Math.max(0, lexScore + pathBonus));
    }
    return { chunk, score };
  });

  scored.sort((a, b) => b.score - a.score);

  const matches: SearchMatch[] = scored.slice(0, topK).map(({ chunk, score }) => ({
    id: chunk.id,
    filePath: chunk.filePath,
    startLine: chunk.startLine,
    endLine: chunk.endLine,
    language: chunk.language,
    content: chunk.content,
    score: Number(score.toFixed(3)),
    retrievalMode: activeMode,
  }));

  return { matches, retrievalMode: activeMode };
}

// Simple bounded in-memory vector store (LRU up to 10 repositories)
const MAX_CACHED_REPOS = 10;
const repoStore = new Map<string, IndexedRepository>();

export function makeRepoKey(owner: string, repo: string, branch?: string): string {
  const b = (branch || "default").toLowerCase();
  return `${owner.toLowerCase()}/${repo.toLowerCase()}@${b}`;
}

export function saveIndexedRepo(entry: IndexedRepository): void {
  if (repoStore.has(entry.key)) {
    repoStore.delete(entry.key);
  } else if (repoStore.size >= MAX_CACHED_REPOS) {
    const oldestKey = repoStore.keys().next().value;
    if (oldestKey) repoStore.delete(oldestKey);
  }
  repoStore.set(entry.key, entry);
}

export function getIndexedRepo(key: string): IndexedRepository | undefined {
  const item = repoStore.get(key);
  if (item) {
    // Refresh LRU order
    repoStore.delete(key);
    repoStore.set(key, item);
  }
  return item;
}

export function listIndexedRepos(): Array<{
  key: string;
  fullName: string;
  description: string;
  language: string;
  stars: number;
  filesIndexed: number;
  chunksCount: number;
  retrievalMode: "vector" | "lexical";
  indexedAt: string;
}> {
  return Array.from(repoStore.values())
    .reverse()
    .map((r) => ({
      key: r.key,
      fullName: r.metadata.fullName,
      description: r.metadata.description,
      language: r.metadata.language,
      stars: r.metadata.stars,
      filesIndexed: r.files.length,
      chunksCount: r.chunks.length,
      retrievalMode: r.retrievalMode,
      indexedAt: r.indexedAt,
    }));
}
