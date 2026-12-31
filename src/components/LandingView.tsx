import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  BookOpen,
  Bug,
  FileCode2,
  GitCommitHorizontal,
  Layers,
  Loader2,
  MessageSquareCode,
  Search,
  Star,
} from "lucide-react";
import type { IndexProgress, SavedRepoEntry } from "../types.ts";

interface LandingViewProps {
  isIndexing: boolean;
  progress: IndexProgress | null;
  error: string | null;
  recentRepos: SavedRepoEntry[];
  onIndexRepo: (url: string) => void;
  onOpenGuide: () => void;
}

const SAMPLE_REPOS = [
  { url: "https://github.com/pmndrs/zustand", name: "pmndrs/zustand", lang: "TypeScript", desc: "Minimal React state management" },
  { url: "https://github.com/expressjs/express", name: "expressjs/express", lang: "JavaScript", desc: "Fast minimalist web framework" },
  { url: "https://github.com/vitejs/vite", name: "vitejs/vite", lang: "TypeScript", desc: "Next-generation frontend tooling" },
  { url: "https://github.com/pallets/flask", name: "pallets/flask", lang: "Python", desc: "Lightweight WSGI web framework" },
];

const PIPELINE_STAGES: Array<{ id: IndexProgress["step"]; label: string }> = [
  { id: "metadata", label: "Fetch Repo" },
  { id: "tree", label: "Scan Tree" },
  { id: "files", label: "Read Files" },
  { id: "chunking", label: "Chunk Code" },
  { id: "embedding", label: "Embed Vectors" },
];

const CORE_CAPABILITIES = [
  {
    icon: MessageSquareCode,
    title: "Chat with Codebase",
    body: "Ask architectural or implementation questions in plain English and receive streamed answers grounded in exact file paths and line numbers.",
  },
  {
    icon: Search,
    title: "Semantic Code Search",
    body: "Search by meaning instead of exact variable names using vector embeddings and cosine similarity across every indexed source chunk.",
  },
  {
    icon: Layers,
    title: "Architecture Summary",
    body: "Automatically map modules, entry points, frameworks, and data flow from any repository tree and core source files.",
  },
  {
    icon: FileCode2,
    title: "AI Code Explanation",
    body: "Open any file from the interactive tree to read line-numbered source code and generate a clear walkthrough of its role and edge cases.",
  },
  {
    icon: BookOpen,
    title: "Auto Documentation",
    body: "Draft clean, copy-ready Markdown documentation covering setup, project layout, configuration scripts, and key exports.",
  },
  {
    icon: Bug,
    title: "Bug Detection",
    body: "Inspect indexed source files for concrete logic errors, security risks, or unhandled edge cases with exact fix suggestions.",
  },
  {
    icon: GitCommitHorizontal,
    title: "Commit History Analysis",
    body: "Summarize the latest 20 commits to surface engineering focus areas, contributor cadence, churn hotspots, and message hygiene.",
  },
  {
    icon: ArrowRight,
    title: "Interactive Pipeline Guide",
    body: "Explore every step behind the Retrieval-Augmented Generation workflow—from GitHub API ingestion to vector math and streamed synthesis.",
  },
];

export function LandingView({
  isIndexing,
  progress,
  error,
  recentRepos,
  onIndexRepo,
  onOpenGuide,
}: LandingViewProps) {
  const [urlInput, setUrlInput] = useState("");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || isIndexing) return;
    onIndexRepo(urlInput.trim());
  };

  const activeStepIdx = progress
    ? PIPELINE_STAGES.findIndex((s) => s.id === progress.step)
    : -1;

  return (
    <div className="relative min-h-[calc(100vh-4rem)]">
      {/* Tasteful ambient radial gradient backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[560px] ambient-hero-light dark:ambient-hero-dark"
      />

      <section className="relative max-w-[1160px] mx-auto px-5 sm:px-8 pt-16 sm:pt-24 pb-20">
        {/* Hero Header */}
        <div className="text-center max-w-3xl mx-auto">
          <h1 className="text-[clamp(2.4rem,5vw,3.9rem)] font-bold tracking-[-0.03em] leading-[1.08] text-slate-900 dark:text-white">
            Understand <span className="gradient-text">any GitHub repository</span> in seconds
          </h1>
          <p className="mt-5 text-base sm:text-lg text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl mx-auto">
            Paste a public GitHub URL to index its source files, compute vector embeddings, search semantically, chat with cited code, and generate architecture docs or bug reviews.
          </p>
        </div>

        {/* Main Import Input Surface */}
        <div className="mt-10 max-w-2xl mx-auto">
          <form
            onSubmit={handleSubmit}
            className="p-2 rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800 shadow-xl shadow-slate-900/5 dark:shadow-indigo-950/30 focus-within:border-indigo-500/70 transition-colors"
          >
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1 flex items-center">
                <Search className="w-4 h-4 text-slate-400 ml-3.5 shrink-0" />
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  disabled={isIndexing}
                  placeholder="https://github.com/owner/repository"
                  aria-label="GitHub repository URL"
                  className="w-full h-12 px-3 bg-transparent text-[15px] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none disabled:opacity-60 font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={isIndexing || !urlInput.trim()}
                className="h-12 px-6 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 via-blue-500 to-sky-500 hover:from-indigo-400 hover:via-blue-400 hover:to-sky-400 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-150 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-md shadow-indigo-500/20"
              >
                {isIndexing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Indexing</span>
                  </>
                ) : (
                  <>
                    <span>Index Repository</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Error message */}
          {error && (
            <div
              role="alert"
              className="mt-4 px-4 py-3 rounded-xl border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-sm text-rose-700 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          {/* Live 5-Step Indexing Progress */}
          {isIndexing && progress && (
            <div className="mt-6 p-5 rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between gap-4 mb-3">
                <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                  {progress.label}
                </p>
                <span className="text-xs font-mono tabular-nums text-indigo-600 dark:text-sky-400 shrink-0">
                  {progress.percent}%
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-sky-500 to-violet-500 transition-all duration-300 ease-out"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
              <div className="mt-4 grid grid-cols-5 gap-2">
                {PIPELINE_STAGES.map((stage, idx) => {
                  const done = idx < activeStepIdx;
                  const active = idx === activeStepIdx;
                  return (
                    <div key={stage.id} className="text-center">
                      <div
                        className={`text-[11px] font-medium truncate transition-colors ${
                          done
                            ? "text-emerald-600 dark:text-emerald-400"
                            : active
                            ? "text-indigo-600 dark:text-sky-400"
                            : "text-slate-400 dark:text-slate-600"
                        }`}
                      >
                        {idx + 1}. {stage.label}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quick Try Sample Repositories */}
          {!isIndexing && (
            <div className="mt-6">
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center mb-3">
                Try a public repository
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {SAMPLE_REPOS.map((repo) => (
                  <button
                    key={repo.url}
                    type="button"
                    onClick={() => {
                      setUrlInput(repo.url);
                      onIndexRepo(repo.url);
                    }}
                    className="group text-left px-4 py-3 rounded-xl bg-white/80 dark:bg-[#0D1322]/80 border border-slate-200/80 dark:border-slate-800/80 hover:border-indigo-400/60 dark:hover:border-indigo-500/50 transition-all duration-150 cursor-pointer flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 font-mono truncate">
                        {repo.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {repo.lang} <span aria-hidden="true">·</span> {repo.desc}
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 dark:group-hover:text-sky-400 group-hover:translate-x-0.5 transition-all shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Recent Repositories (persisted locally) */}
        {recentRepos.length > 0 && !isIndexing && (
          <div className="mt-14 max-w-4xl mx-auto">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-200 mb-3">
              Recently Opened
            </h2>
            <div className="divide-y divide-slate-200 dark:divide-slate-800/80 border-y border-slate-200 dark:border-slate-800/80">
              {recentRepos.slice(0, 4).map((item) => (
                <button
                  key={item.url}
                  type="button"
                  onClick={() => onIndexRepo(item.url)}
                  className="w-full py-3.5 px-2 flex items-center justify-between gap-4 hover:bg-slate-100/70 dark:hover:bg-slate-900/50 transition-colors cursor-pointer text-left"
                >
                  <div className="min-w-0 flex items-center gap-3">
                    <span className="text-sm font-mono font-medium text-slate-900 dark:text-white truncate">
                      {item.fullName}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline">
                      {item.language}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums shrink-0">
                    <span className="inline-flex items-center gap-1">
                      <Star className="w-3.5 h-3.5 text-amber-500/90" />
                      {item.stars.toLocaleString()}
                    </span>
                    <span>Re-open</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Capabilities Section */}
      <section className="max-w-[1160px] mx-auto px-5 sm:px-8 pb-24 border-t border-slate-200/80 dark:border-slate-800/70 pt-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Complete codebase intelligence
            </h2>
            <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-xl">
              Every workflow from the GitHub Knowledge Assistant architecture runs live against real public repositories.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenGuide}
            className="text-sm font-medium text-indigo-600 dark:text-sky-400 hover:underline underline-offset-4 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>See how it works step-by-step</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-10">
          {CORE_CAPABILITIES.map((cap, idx) => {
            const Icon = cap.icon;
            return (
              <div key={cap.title} className="group">
                <div className="flex items-center gap-3 mb-3">
                  <span className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800/70 flex items-center justify-center text-indigo-600 dark:text-sky-400">
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500">
                    0{idx + 1}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {cap.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {cap.body}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
