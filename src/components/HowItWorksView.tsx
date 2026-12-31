import { useState } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import type { IndexedRepoState } from "../types.ts";

interface HowItWorksViewProps {
  repo: IndexedRepoState | null;
  onStartImport: () => void;
}

interface PipelineStep {
  num: string;
  title: string;
  subtitle: string;
  whatHappens: string;
  technicalDetail: string;
  realExample: string;
  blueprintStack: string;
  liveStack: string;
}

const STEPS: PipelineStep[] = [
  {
    num: "01",
    title: "URL Validation & GitHub Ingestion",
    subtitle: "Turning a pasted link into structured repository data",
    whatHappens:
      "When you paste a GitHub URL, the backend parses the owner, repository name, and optional branch. It strictly rejects non-GitHub hosts and unsafe paths, then requests official repository metadata, the full recursive file tree, and the latest 20 commits from the GitHub REST API.",
    technicalDetail:
      "Strict allowlist validation restricts outbound server requests strictly to api.github.com and raw.githubusercontent.com. If a repository is public, no setup is required; an optional GITHUB_TOKEN environment variable raises API rate limits.",
    realExample:
      'Input: "https://github.com/pmndrs/zustand"\nOutput: metadata (stars, language, branch), recursive tree paths, last 20 commits.',
    blueprintStack: "GitHub API + Node.js / Express",
    liveStack: "Express (server/github.ts) + GitHub REST API v3",
  },
  {
    num: "02",
    title: "Smart File Prioritization & Download",
    subtitle: "Selecting the highest-signal source code",
    whatHappens:
      "Real repositories can contain thousands of generated files, lockfiles, images, and dependencies. RepoLens skips binaries and folders like node_modules or dist, then ranks text files so READMEs, package manifests, entry points, and evenly distributed source modules are downloaded first.",
    technicalDetail:
      "Each file receives a priority score based on filename (README, package.json, schema.prisma, server.ts), folder depth, and directory diversity cap. Up to 30 high-value files are downloaded concurrently with safe timeouts and size limits.",
    realExample:
      "Skipped: package-lock.json, dist/*, *.png, node_modules/*\nPrioritized: README.md (1000) -> package.json (950) -> src/index.ts (815)",
    blueprintStack: "Ingestion Worker + Queue",
    liveStack: "Concurrent bounded downloader (6 workers) in server/github.ts",
  },
  {
    num: "03",
    title: "Line-Aware Overlapping Chunking",
    subtitle: "Breaking files into searchable context blocks",
    whatHappens:
      "AI models perform best when given focused, relevant passages instead of dumping an entire repository into one prompt. Every downloaded file is sliced into overlapping blocks of roughly 110 lines with a 15-line overlap so functions spanning chunk boundaries never lose context.",
    technicalDetail:
      "Each chunk keeps exact metadata: filePath, startLine, endLine, language, and raw content. Those exact line numbers power the clickable source citations beneath every chat answer and semantic search result.",
    realExample:
      "Chunk c_12: { filePath: 'src/store.ts', startLine: 1, endLine: 110 }\nChunk c_13: { filePath: 'src/store.ts', startLine: 96, endLine: 205 } (15-line overlap)",
    blueprintStack: "LangChain Text Splitter",
    liveStack: "Custom line-aware chunker in server/rag.ts",
  },
  {
    num: "04",
    title: "Vector Embeddings Generation",
    subtitle: "Converting code into semantic math vectors",
    whatHappens:
      "Each code chunk is sent in batches to the embedding model, which turns the meaning of the code and file path into a high-dimensional list of numbers (a vector). Code that performs similar tasks ends up pointing in similar mathematical directions—even if it uses different variable names.",
    technicalDetail:
      "RepoLens calls Gemini Embedding (gemini-embedding-2) via the @google/genai server SDK with bounded concurrency (8 workers, 1 chunk per call for distinct 3072-dim vectors). If embeddings are temporarily unavailable, it falls back cleanly to normalized TF-IDF term vectors.",
    realExample:
      "Chunk text -> [0.024, -0.081, 0.145, ... ] (dense floating-point vector)\nStored alongside term-frequency map for hybrid scoring.",
    blueprintStack: "OpenAI Embedding Models + Pinecone / Qdrant",
    liveStack: "gemini-embedding-2 + in-memory LRU vector store",
  },
  {
    num: "05",
    title: "Semantic Search & Cosine Similarity",
    subtitle: "Finding the closest matching code for your question",
    whatHappens:
      "When you type a natural-language question or search query, it is converted into a vector using the exact same embedding model. The backend computes the cosine similarity angle between your query vector and every indexed chunk vector to return the highest-scoring matches.",
    technicalDetail:
      "Formula: cos(theta) = (A · B) / (||A|| × ||B||). RepoLens blends vector cosine similarity (88%) with exact lexical token overlap (12%) plus a subtle path-name boost so both conceptual queries and exact symbol lookups work reliably.",
    realExample:
      'Query: "where is authentication checked?"\nTop match: server/auth.ts L18-L64 -> 0.84 (84% similarity)',
    blueprintStack: "Vector Database Similarity Search",
    liveStack: "Hybrid cosine + lexical ranker in server/rag.ts",
  },
  {
    num: "06",
    title: "Retrieval-Augmented Generation (RAG)",
    subtitle: "Grounded answers streamed token-by-token",
    whatHappens:
      "Before generating an answer, the server injects the top retrieved code chunks, directory overview, and repository metadata into a structured prompt. The model is instructed to ground every claim strictly in those real files and stream the Markdown response live to your browser via Server-Sent Events.",
    technicalDetail:
      "Using SSE (text/event-stream), citations arrive immediately before the first text token so you can inspect the exact source files while the answer streams in. The same backend also powers Architecture Summary, Auto Docs, Bug Detection, File Explanation, and Commit Analysis.",
    realExample:
      "Event 1: event: citations (file paths + line numbers + scores)\nEvent 2..N: event: delta (streamed Markdown tokens)",
    blueprintStack: "OpenAI / Claude + Streaming API",
    liveStack: "Gemini Interactions API (gemini-3.5-flash-lite) via SSE stream",
  },
];

const STACK_COMPARISON = [
  { layer: "Frontend", reference: "Next.js, Tailwind CSS, shadcn/ui", running: "React 19, Vite, Tailwind CSS v4, Lucide" },
  { layer: "Backend", reference: "Node.js, Express.js", running: "Express.js (server.ts) + SSE streaming" },
  { layer: "AI & Chat", reference: "OpenAI / Claude, LangChain", running: "@google/genai Interactions API (gemini-3.5-flash-lite)" },
  { layer: "Embeddings", reference: "Embedding Models", running: "gemini-embedding-2 (server-side)" },
  { layer: "Vector Store", reference: "Pinecone / Qdrant", running: "In-memory LRU vector store + Cosine similarity" },
  { layer: "Persistence", reference: "PostgreSQL, Prisma ORM, Redis", running: "Server LRU cache + Browser localStorage history" },
  { layer: "External API", reference: "GitHub API", running: "GitHub REST API v3 + raw.githubusercontent.com" },
];

export function HowItWorksView({ repo, onStartImport }: HowItWorksViewProps) {
  const [selectedStep, setSelectedStep] = useState(0);
  const current = STEPS[selectedStep];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-10 sm:py-14">
      {/* Header */}
      <div className="max-w-3xl">
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
          How RepoLens works, <span className="gradient-text">step by step</span>
        </h1>
        <p className="mt-3 text-base text-slate-600 dark:text-slate-400 leading-relaxed">
          Under the hood, this platform implements a real Retrieval-Augmented Generation (RAG) pipeline. Every stage below runs live on the server whenever you index a repository or ask a question.
        </p>
      </div>

      {/* Interactive Live Summary if a repo is loaded */}
      {repo && (
        <div className="mt-8 p-5 rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-6">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Active Repository</p>
            <p className="mt-1 text-sm font-mono font-semibold text-slate-900 dark:text-white truncate">
              {repo.metadata.fullName}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Files Indexed</p>
            <p className="mt-1 text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {repo.indexedFilePaths.length} / {repo.tree.filter((n) => n.type === "blob").length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Code Chunks</p>
            <p className="mt-1 text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {repo.chunksCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Vector Mode</p>
            <p className="mt-1 text-sm font-mono font-semibold text-indigo-600 dark:text-sky-400">
              {repo.retrievalMode === "vector" ? `${repo.embeddingDims}-dim` : "Lexical"}
            </p>
          </div>
        </div>
      )}

      {/* Visual Stepper Selector */}
      <div className="mt-10 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {STEPS.map((step, idx) => {
          const isActive = idx === selectedStep;
          return (
            <button
              key={step.num}
              type="button"
              onClick={() => setSelectedStep(idx)}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                isActive
                  ? "bg-white dark:bg-[#11192E] border-indigo-500/70 shadow-sm"
                  : "bg-white/60 dark:bg-[#0D1322]/60 border-slate-200 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700"
              }`}
            >
              <span
                className={`text-xs font-mono tabular-nums font-semibold ${
                  isActive ? "text-indigo-600 dark:text-sky-400" : "text-slate-400 dark:text-slate-500"
                }`}
              >
                {step.num}
              </span>
              <p className="mt-1 text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                {step.title.split(" ").slice(0, 2).join(" ")}
              </p>
            </button>
          );
        })}
      </div>

      {/* Selected Step Detail Panel */}
      <div className="mt-5 p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800">
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800/80">
          <div>
            <p className="text-xs font-mono text-indigo-600 dark:text-sky-400 mb-1">
              Step {current.num} of 06
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              {current.title}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {current.subtitle}
            </p>
          </div>
          <div className="hidden sm:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSelectedStep((prev) => (prev - 1 + STEPS.length) % STEPS.length)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setSelectedStep((prev) => (prev + 1) % STEPS.length)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-500 hover:bg-indigo-400 text-white cursor-pointer"
            >
              Next Step
            </button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-2">
                What happens
              </h3>
              <p className="text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
                {current.whatHappens}
              </p>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-2">
                Under the hood
              </h3>
              <p className="text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
                {current.technicalDetail}
              </p>
            </div>
          </div>

          <div className="space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-2">
                Concrete Example
              </h3>
              <pre className="p-4 rounded-xl bg-slate-950 text-sky-200/95 font-mono text-[12.5px] leading-relaxed overflow-x-auto border border-slate-800">
                <code>{current.realExample}</code>
              </pre>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Reference Blueprint
                </p>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  {current.blueprintStack}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Running in RepoLens
                </p>
                <p className="text-sm font-medium text-indigo-600 dark:text-sky-400 inline-flex items-start gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{current.liveStack}</span>
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tech Stack Mapping Table */}
      <div className="mt-14">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white mb-2">
          Architecture Stack Mapping
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mb-5">
          How each layer from the GitHub Knowledge Assistant blueprint maps to the live full-stack application you are running now.
        </p>

        <div className="overflow-x-auto rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left text-sm border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-900/70 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-5 py-3 font-semibold">Layer</th>
                <th className="px-5 py-3 font-semibold">Blueprint Infographic</th>
                <th className="px-5 py-3 font-semibold">Live Implementation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {STACK_COMPARISON.map((row) => (
                <tr key={row.layer} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="px-5 py-3.5 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                    {row.layer}
                  </td>
                  <td className="px-5 py-3.5 text-slate-600 dark:text-slate-400">
                    {row.reference}
                  </td>
                  <td className="px-5 py-3.5 text-indigo-600 dark:text-sky-400 font-medium">
                    {row.running}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* CTA */}
      <div className="mt-12 p-6 sm:p-8 rounded-2xl bg-gradient-to-r from-indigo-500/10 via-sky-500/10 to-violet-500/10 border border-indigo-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
            Ready to trace it on a real repo?
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Import any public GitHub URL to watch all six steps run in real time.
          </p>
        </div>
        <button
          type="button"
          onClick={onStartImport}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-sky-500 hover:from-indigo-400 hover:to-sky-400 transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>Import Repository</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
