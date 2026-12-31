import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { extractGeminiError, getGeminiClient, MODEL_CHAT } from "./server/gemini.ts";
import {
  detectLanguage,
  downloadSelectedFiles,
  fetchGitHubCommits,
  fetchGitHubMetadata,
  fetchGitHubTree,
  fetchRawFileContent,
  parseGitHubUrl,
  selectKeyFiles,
  validateRelativeRepoPath,
} from "./server/github.ts";
import {
  chunkFiles,
  embedChunks,
  getIndexedRepo,
  listIndexedRepos,
  makeRepoKey,
  saveIndexedRepo,
  searchRepository,
} from "./server/rag.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: "2mb" }));

function writeSseEvent(res: express.Response, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function buildDirectoryOverview(treePaths: string[]): string {
  const sample = treePaths.slice(0, 120).join("\n");
  const extra = treePaths.length > 120 ? `\n... (${treePaths.length - 120} more paths)` : "";
  return sample + extra;
}

function formatContextForPrompt(
  chunks: Array<{ filePath: string; startLine: number; endLine: number; language: string; content: string; score?: number }>
): string {
  return chunks
    .map(
      (c, i) =>
        `[SOURCE ${i + 1}] ${c.filePath} (lines ${c.startLine}-${c.endLine})\n\`\`\`${c.language}\n${c.content}\n\`\`\``
    )
    .join("\n\n");
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/repos", (_req, res) => {
  res.json({ repos: listIndexedRepos() });
});

// Stream step-by-step repository indexing via SSE
app.post("/api/repo/index", async (req, res) => {
  const rawUrl = typeof req.body?.url === "string" ? req.body.url : "";
  const forceRefresh = Boolean(req.body?.force);

  let parsed: { owner: string; repo: string; branch?: string };
  try {
    parsed = parseGitHubUrl(rawUrl);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Invalid GitHub URL." });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  let aborted = false;
  res.on("close", () => {
    if (!res.writableEnded) {
      aborted = true;
    }
  });

  try {
    writeSseEvent(res, "progress", {
      step: "metadata",
      label: `Fetching metadata for ${parsed.owner}/${parsed.repo}`,
      percent: 12,
    });

    const metadata = await fetchGitHubMetadata(parsed.owner, parsed.repo);
    const branch = parsed.branch || metadata.defaultBranch;
    const key = makeRepoKey(metadata.owner, metadata.repo, branch);

    if (!forceRefresh) {
      const existing = getIndexedRepo(key);
      if (existing) {
        writeSseEvent(res, "done", {
          key: existing.key,
          metadata: existing.metadata,
          branch,
          tree: existing.tree,
          commits: existing.commits,
          indexedFilePaths: existing.files.map((f) => f.path),
          chunksCount: existing.chunks.length,
          retrievalMode: existing.retrievalMode,
          embeddingDims: existing.embeddingDims,
          indexedAt: existing.indexedAt,
          cached: true,
        });
        res.end();
        return;
      }
    }

    if (aborted) return;

    writeSseEvent(res, "progress", {
      step: "tree",
      label: `Scanning file tree on branch "${branch}"`,
      percent: 28,
    });

    const [tree, commits] = await Promise.all([
      fetchGitHubTree(metadata.owner, metadata.repo, branch),
      fetchGitHubCommits(metadata.owner, metadata.repo, branch),
    ]);

    if (aborted) return;

    const selectedNodes = selectKeyFiles(tree, 30);
    writeSseEvent(res, "progress", {
      step: "files",
      label: `Downloading ${selectedNodes.length} key source & config files`,
      percent: 48,
    });

    const files = await downloadSelectedFiles(metadata.owner, metadata.repo, branch, selectedNodes, 6);
    if (aborted) return;

    writeSseEvent(res, "progress", {
      step: "chunking",
      label: `Splitting ${files.length} files into overlapping code chunks`,
      percent: 68,
    });

    const chunks = chunkFiles(files);
    if (aborted) return;

    writeSseEvent(res, "progress", {
      step: "embedding",
      label: `Generating semantic vector embeddings for ${chunks.length} chunks`,
      percent: 84,
    });

    const { mode, dims } = await embedChunks(chunks);
    const indexedAt = new Date().toISOString();

    const entry = {
      key,
      metadata: { ...metadata, defaultBranch: branch },
      tree,
      commits,
      files,
      chunks,
      retrievalMode: mode,
      indexedAt,
      embeddingDims: dims,
    };

    saveIndexedRepo(entry);

    writeSseEvent(res, "done", {
      key: entry.key,
      metadata: entry.metadata,
      branch,
      tree: entry.tree,
      commits: entry.commits,
      indexedFilePaths: entry.files.map((f) => f.path),
      chunksCount: entry.chunks.length,
      retrievalMode: entry.retrievalMode,
      embeddingDims: entry.embeddingDims,
      indexedAt: entry.indexedAt,
      cached: false,
    });
  } catch (err) {
    if (!res.writableEnded) {
      const message = err instanceof Error ? err.message : "Failed to index repository.";
      writeSseEvent(res, "error", { error: message });
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

// Fetch single file content (from index cache if present, otherwise directly from raw GitHub)
app.get("/api/repo/file", async (req, res) => {
  try {
    const owner = String(req.query.owner || "").trim();
    const repo = String(req.query.repo || "").trim();
    const branch = String(req.query.branch || "main").trim();
    const filePath = validateRelativeRepoPath(String(req.query.path || ""));

    // Re-validate owner/repo
    const parsed = parseGitHubUrl(`${owner}/${repo}`);
    if (!branch || branch.includes("..") || !/^[a-zA-Z0-9._\-/]+$/.test(branch)) {
      res.status(400).json({ error: "Invalid branch name." });
      return;
    }

    const key = makeRepoKey(parsed.owner, parsed.repo, branch);
    const cached = getIndexedRepo(key);
    const indexedFile = cached?.files.find((f) => f.path === filePath);

    if (indexedFile) {
      res.json({
        path: indexedFile.path,
        language: indexedFile.language,
        content: indexedFile.content,
        indexed: true,
      });
      return;
    }

    const content = await fetchRawFileContent(parsed.owner, parsed.repo, branch, filePath, 32000);
    res.json({
      path: filePath,
      language: detectLanguage(filePath),
      content,
      indexed: false,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Unable to load file." });
  }
});

// Semantic vector code search
app.post("/api/repo/search", async (req, res) => {
  try {
    const key = typeof req.body?.repoKey === "string" ? req.body.repoKey : "";
    const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
    const topK = Math.min(Math.max(Number(req.body?.topK) || 8, 1), 16);

    if (!key || !query) {
      res.status(400).json({ error: "Repository key and search query are required." });
      return;
    }

    const indexed = getIndexedRepo(key);
    if (!indexed) {
      res.status(404).json({ error: "Repository index expired. Please re-index the repository." });
      return;
    }

    const result = await searchRepository(indexed, query, topK);
    res.json(result);
  } catch (err) {
    const { status, message } = extractGeminiError(err);
    res.status(status).json({ error: message });
  }
});

// RAG Streaming Chat with Codebase
app.post("/api/repo/chat", async (req, res) => {
  const key = typeof req.body?.repoKey === "string" ? req.body.repoKey : "";
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  const history = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];

  if (!key || !message) {
    res.status(400).json({ error: "Repository key and message are required." });
    return;
  }

  const indexed = getIndexedRepo(key);
  if (!indexed) {
    res.status(404).json({ error: "Repository index not found on server. Please re-index it." });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  let aborted = false;
  res.on("close", () => {
    if (!res.writableEnded) {
      aborted = true;
    }
  });

  try {
    const { matches, retrievalMode } = await searchRepository(indexed, message, 7);

    writeSseEvent(res, "citations", {
      retrievalMode,
      citations: matches.map((m) => ({
        filePath: m.filePath,
        startLine: m.startLine,
        endLine: m.endLine,
        score: m.score,
        language: m.language,
      })),
    });

    const ai = getGeminiClient();
    const treeOverview = buildDirectoryOverview(indexed.tree.map((t) => t.path));
    const sourceContext = formatContextForPrompt(matches);

    const recentHistoryText = history
      .filter(
        (h: unknown): h is { role: string; content: string } =>
          Boolean(h && typeof h === "object" && "role" in h && "content" in h)
      )
      .map((h: { role: string; content: string }) =>
        `${h.role === "user" ? "User" : "Assistant"}: ${String(h.content).slice(0, 1200)}`
      )
      .join("\n\n");

    const systemInstruction = `You are RepoLens, an expert senior software engineer analyzing the GitHub repository "${indexed.metadata.fullName}".
Answer accurately and clearly using the retrieved codebase snippets and directory tree provided.
Rules:
- Reference exact file paths and line ranges (like \`src/index.ts:12-40\`) whenever making claims about code.
- If a detail is not visible in the retrieved files, state that honestly instead of guessing.
- Keep answers well-structured with clean Markdown headings, concise bullet points, and fenced code blocks where helpful.
- Never fabricate functions, files, or dependencies that aren't in the context.`;

    const promptInput = [
      `Repository: ${indexed.metadata.fullName} (branch: ${indexed.metadata.defaultBranch})`,
      `Description: ${indexed.metadata.description}`,
      `Primary Language: ${indexed.metadata.language} | Stars: ${indexed.metadata.stars} | Files indexed: ${indexed.files.length} / ${indexed.tree.length}`,
      `\nDirectory Structure (sample):\n${treeOverview}`,
      `\nRetrieved Code Context (${retrievalMode === "vector" ? "Semantic Vector Match" : "Lexical Match"}):\n${sourceContext}`,
      recentHistoryText ? `\nRecent Conversation:\n${recentHistoryText}` : "",
      `\nUser Question:\n${message}`,
    ]
      .filter(Boolean)
      .join("\n");

    const stream = await ai.interactions.create({
      model: MODEL_CHAT,
      input: promptInput,
      system_instruction: systemInstruction,
      stream: true,
      store: false,
    });

    let emittedText = false;
    for await (const event of stream) {
      if (aborted) break;
      if (event.event_type === "step.delta" && event.delta?.type === "text" && event.delta.text) {
        emittedText = true;
        writeSseEvent(res, "delta", { text: event.delta.text });
      }
    }

    if (!aborted && !emittedText) {
      writeSseEvent(res, "error", {
        error: "The model returned an empty response. Please try rephrasing your question.",
      });
    } else if (!aborted) {
      writeSseEvent(res, "done", { ok: true });
    }
  } catch (err) {
    if (!aborted && !res.writableEnded) {
      const { message: errMsg } = extractGeminiError(err);
      writeSseEvent(res, "error", { error: errMsg });
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

// Dedicated AI Analysis endpoints (architecture, docs, bugs, commits, explain)
type AnalysisMode = "architecture" | "docs" | "bugs" | "commits" | "explain";

app.post("/api/repo/analyze", async (req, res) => {
  const key = typeof req.body?.repoKey === "string" ? req.body.repoKey : "";
  const mode = String(req.body?.mode || "") as AnalysisMode;
  const targetFilePath = typeof req.body?.filePath === "string" ? req.body.filePath : "";
  const targetFileContent = typeof req.body?.fileContent === "string" ? req.body.fileContent : "";

  const validModes: AnalysisMode[] = ["architecture", "docs", "bugs", "commits", "explain"];
  if (!key || !validModes.includes(mode)) {
    res.status(400).json({ error: "Invalid repository key or analysis mode." });
    return;
  }

  const indexed = getIndexedRepo(key);
  if (!indexed) {
    res.status(404).json({ error: "Repository index not found on server. Please re-index it." });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  let aborted = false;
  res.on("close", () => {
    if (!res.writableEnded) {
      aborted = true;
    }
  });

  try {
    const ai = getGeminiClient();
    const treeOverview = buildDirectoryOverview(indexed.tree.map((t) => t.path));
    const coreFilesSnippet = indexed.files
      .slice(0, 14)
      .map(
        (f) =>
          `### File: ${f.path} (${f.language})\n\`\`\`${f.language}\n${f.content.slice(0, 3000)}\n\`\`\``
      )
      .join("\n\n");

    let systemInstruction = `You are a principal software architect reviewing the GitHub repository "${indexed.metadata.fullName}". Ground every claim strictly in the provided repository data. Use clean, concise, publication-grade Markdown.`;
    let promptInput = "";

    if (mode === "architecture") {
      promptInput = `Produce a comprehensive **Architecture Summary** for \`${indexed.metadata.fullName}\`.
Include these sections:
1. **High-Level Purpose & Pattern** (what it does and architectural style)
2. **Tech Stack Breakdown** (frameworks, build tools, languages, runtime)
3. **Module & Directory Map** (responsibilities of key folders/files)
4. **Core Data & Control Flow** (how requests/state move through the system using a clear step-by-step flow)
5. **Key Entry Points & Strengths / Trade-offs**

Repository Metadata:
- Description: ${indexed.metadata.description}
- Primary Language: ${indexed.metadata.language}
- Branch: ${indexed.metadata.defaultBranch}
- Topics: ${indexed.metadata.topics.join(", ") || "None"}

Directory Tree:
${treeOverview}

Key Source Files:
${coreFilesSnippet}`;
    } else if (mode === "docs") {
      promptInput = `Generate crisp, developer-ready **Auto Documentation** (suitable for a modern \`README.md\` or internal engineering wiki) for \`${indexed.metadata.fullName}\`.
Include:
1. **Overview & Key Capabilities**
2. **Prerequisites & Setup** (based strictly on config/manifest files seen)
3. **Project Structure**
4. **Core Modules & Public API Reference** (functions, routes, components, or exports visible in the files)
5. **Configuration & Scripts**

Directory Tree:
${treeOverview}

Key Source Files:
${coreFilesSnippet}`;
    } else if (mode === "bugs") {
      if (targetFilePath) {
        const safePath = validateRelativeRepoPath(targetFilePath);
        const cachedFile = indexed.files.find((f) => f.path === safePath);
        const content = (cachedFile?.content || targetFileContent || "").slice(0, 18000);
        if (!content) {
          writeSseEvent(res, "error", { error: "File content is empty or unavailable." });
          res.end();
          return;
        }
        const lang = detectLanguage(safePath);
        systemInstruction = `You are a principal software engineer performing a focused bug, edge-case, and security review of a single file inside "${indexed.metadata.fullName}". Only cite issues genuinely present in the code.`;
        promptInput = `Review \`${safePath}\` for bugs, unhandled edge cases, error-handling gaps, typing issues, and security risks.
Structure your response with:
1. **File Summary** (overall hygiene observed)
2. **Findings** (Severity: High / Medium / Low, exact line or function reference, root cause, and concrete fixed snippet)
3. **Quick Hardening Tips**

\`\`\`${lang}
${content}
\`\`\``;
      } else {
        promptInput = `Perform a careful **Bug Detection & Code Quality Review** on the indexed source files of \`${indexed.metadata.fullName}\`.
Only report **real, evidence-backed issues** you can actually see in the provided code. Do not invent hypothetical bugs in unseen files.
Structure your report with:
1. **Summary** (overall code hygiene observed across the ${Math.min(indexed.files.length, 14)} reviewed files)
2. **Findings** (for each finding list: Severity — High / Medium / Low, exact \`filePath\`, explanation of the bug/risk/edge-case, and a concrete corrected code snippet)
3. **Recommended Quick Wins** (maintainability, typing, error handling, or security hardening improvements)

Key Source Files:
${coreFilesSnippet}`;
      }
    } else if (mode === "commits") {
      const commitsText =
        indexed.commits.length > 0
          ? indexed.commits
              .map((c) => `- \`${c.sha}\` (${c.date.slice(0, 10)}) by **${c.author}**: ${c.message}`)
              .join("\n")
          : "No recent commits were returned by the GitHub API.";
      promptInput = `Analyze the **Recent Commit History** (last ${indexed.commits.length} commits) for \`${indexed.metadata.fullName}\`.
Include:
1. **Development Focus & Themes** (features, refactors, fixes, docs, dependencies)
2. **Commit Cadence & Contributor Activity** (who authored recent work, frequency patterns)
3. **Notable Changes & Risk Areas** (commits that touch core behavior or indicate churn)
4. **Commit Message Hygiene** (conventions like Conventional Commits or areas to improve)

Repository: ${indexed.metadata.fullName} (branch: ${indexed.metadata.defaultBranch})
Commits:
${commitsText}`;
    } else if (mode === "explain") {
      const safePath = validateRelativeRepoPath(targetFilePath);
      const cachedFile = indexed.files.find((f) => f.path === safePath);
      const content = (cachedFile?.content || targetFileContent || "").slice(0, 18000);
      if (!content) {
        writeSseEvent(res, "error", { error: "File content is empty or unavailable." });
        res.end();
        return;
      }
      const lang = detectLanguage(safePath);
      systemInstruction = `You are a senior engineer giving a crystal-clear code walkthrough of a single file inside "${indexed.metadata.fullName}".`;
      promptInput = `Explain the file \`${safePath}\` clearly for a developer onboarding to this codebase.
Include:
1. **Role in the Repository** (1-2 sentences)
2. **Key Exports, Functions, or Classes** (concise breakdown)
3. **How It Works Step-by-Step** (control flow, state, side effects)
4. **Dependencies & Subtle Edge Cases** (what it relies on and anything to watch out for)

\`\`\`${lang}
${content}
\`\`\``;
    }

    const stream = await ai.interactions.create({
      model: MODEL_CHAT,
      input: promptInput,
      system_instruction: systemInstruction,
      stream: true,
      store: false,
    });

    let emittedText = false;
    for await (const event of stream) {
      if (aborted) break;
      if (event.event_type === "step.delta" && event.delta?.type === "text" && event.delta.text) {
        emittedText = true;
        writeSseEvent(res, "delta", { text: event.delta.text });
      }
    }

    if (!aborted && !emittedText) {
      writeSseEvent(res, "error", {
        error: "The model returned an empty analysis. Please try generating again.",
      });
    } else if (!aborted) {
      writeSseEvent(res, "done", { ok: true });
    }
  } catch (err) {
    if (!aborted && !res.writableEnded) {
      const { message: errMsg } = extractGeminiError(err);
      writeSseEvent(res, "error", { error: errMsg });
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === "production";
  const PORT = Number(process.env.PORT) || 3000;

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`RepoLens server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
