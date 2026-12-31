import { useState, type FormEvent } from "react";
import { ArrowRight, FileCode2, Loader2, Search } from "lucide-react";
import { semanticSearch } from "../lib/api.ts";
import type { IndexedRepoState, SearchMatch } from "../types.ts";

interface SearchPanelProps {
  repo: IndexedRepoState;
  onOpenFile: (path: string, startLine?: number, endLine?: number) => void;
}

const SUGGESTED_QUERIES = [
  "entry point and initialization",
  "error handling and validation",
  "state management or core store",
  "configuration and build scripts",
];

export function SearchPanel({ repo, onOpenFile }: SearchPanelProps) {
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<SearchMatch[]>([]);
  const [mode, setMode] = useState<"vector" | "lexical">(repo.retrievalMode);
  const [hasSearched, setHasSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runSearch = async (raw: string) => {
    const q = raw.trim();
    if (!q || loading) return;
    setLoading(true);
    setError(null);
    setHasSearched(true);
    try {
      const res = await semanticSearch(repo.key, q, 8);
      setMatches(res.matches);
      setMode(res.retrievalMode);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed.");
      setMatches([]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    runSearch(query);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-8 py-8 sm:py-10">
      <div className="mb-6">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Semantic Code Search
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          Describe what the code does in natural language. Queries are matched against {repo.chunksCount} indexed chunks using{" "}
          {repo.retrievalMode === "vector"
            ? "dense vector cosine similarity"
            : "term-frequency vector matching"}.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-1.5 rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800 focus-within:border-indigo-500/70 transition-colors flex items-center gap-2"
      >
        <Search className="w-4 h-4 text-slate-400 ml-3 shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="e.g. where are HTTP routes registered or middleware executed?"
          aria-label="Semantic search query"
          className="flex-1 h-11 bg-transparent text-[15px] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="h-10 px-5 rounded-xl text-sm font-medium text-white bg-gradient-to-r from-indigo-500 to-sky-500 hover:from-indigo-400 hover:to-sky-400 disabled:opacity-50 transition-all inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>Search</span>}
        </button>
      </form>

      {/* Quick queries */}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
        <span>Try:</span>
        {SUGGESTED_QUERIES.map((sq) => (
          <button
            key={sq}
            type="button"
            onClick={() => {
              setQuery(sq);
              runSearch(sq);
            }}
            className="text-indigo-600 dark:text-sky-400 hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
          >
            {sq}
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-6 px-4 py-3 rounded-xl border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-sm text-rose-700 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {/* Results */}
      <div className="mt-8 space-y-4">
        {loading && (
          <div className="py-12 flex items-center justify-center gap-2.5 text-sm text-slate-500 dark:text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
            <span>Computing query similarity across indexed chunks...</span>
          </div>
        )}

        {!loading && hasSearched && matches.length === 0 && !error && (
          <div className="py-12 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-800">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No matching code chunks were found. Try phrasing your search with broader terms.
            </p>
          </div>
        )}

        {!loading && matches.length > 0 && (
          <>
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>
                Showing top {matches.length} matches
              </span>
              <span className="font-mono">
                Retrieval: {mode === "vector" ? "Vector Cosine Similarity" : "Lexical TF-IDF"}
              </span>
            </div>

            {matches.map((m) => (
              <div
                key={m.id}
                className="overflow-hidden rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800 hover:border-indigo-400/60 dark:hover:border-indigo-500/50 transition-colors"
              >
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => onOpenFile(m.filePath, m.startLine, m.endLine)}
                    className="inline-flex items-center gap-2 min-w-0 text-left group cursor-pointer"
                  >
                    <FileCode2 className="w-4 h-4 text-indigo-500 dark:text-sky-400 shrink-0" />
                    <span className="text-sm font-mono font-medium text-slate-900 dark:text-white group-hover:underline truncate">
                      {m.filePath}
                    </span>
                  </button>
                  <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                    <span>Lines {m.startLine}–{m.endLine}</span>
                    <span className="text-indigo-600 dark:text-sky-400 font-semibold">
                      {(m.score * 100).toFixed(1)}% match
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenFile(m.filePath, m.startLine, m.endLine)}
                      className="text-slate-400 hover:text-indigo-500 dark:hover:text-sky-400 transition-colors cursor-pointer"
                      aria-label={`Open ${m.filePath}`}
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <pre className="p-4 overflow-x-auto text-[12.5px] leading-relaxed bg-slate-950 text-slate-200 font-mono max-h-60">
                  <code>{m.content}</code>
                </pre>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
