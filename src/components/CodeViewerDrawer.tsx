import { useEffect, useState } from "react";
import { BookOpen, Bug, Check, Copy, ExternalLink, Loader2, X } from "lucide-react";
import { fetchRepoFile, streamRepoAnalysis } from "../lib/api.ts";
import type { IndexedRepoState } from "../types.ts";
import { MarkdownRenderer } from "./MarkdownRenderer.tsx";

interface CodeViewerDrawerProps {
  repo: IndexedRepoState;
  filePath: string | null;
  highlightStart?: number;
  highlightEnd?: number;
  onClose: () => void;
}

export function CodeViewerDrawer({
  repo,
  filePath,
  highlightStart,
  highlightEnd,
  onClose,
}: CodeViewerDrawerProps) {
  const [content, setContent] = useState("");
  const [language, setLanguage] = useState("text");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [analysisMode, setAnalysisMode] = useState<"explain" | "bugs" | null>(null);
  const [analysisText, setAnalysisText] = useState("");
  const [analyzing, setAnalyzing] = useState(false);

  useEffect(() => {
    if (!filePath) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setAnalysisMode(null);
    setAnalysisText("");

    fetchRepoFile(repo.metadata.owner, repo.metadata.repo, repo.branch, filePath)
      .then((res) => {
        if (!cancelled) {
          setContent(res.content);
          setLanguage(res.language);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load file.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [repo.metadata.owner, repo.metadata.repo, repo.branch, filePath]);

  useEffect(() => {
    if (!filePath) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filePath, onClose]);

  if (!filePath) return null;

  const lines = content.split(/\r?\n/);
  const githubFileUrl = `${repo.metadata.url}/blob/${encodeURIComponent(repo.branch)}/${filePath
    .split("/")
    .map(encodeURIComponent)
    .join("/")}${highlightStart ? `#L${highlightStart}${highlightEnd ? `-L${highlightEnd}` : ""}` : ""}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const runAnalysis = async (mode: "explain" | "bugs") => {
    if (!content || analyzing) return;
    setAnalysisMode(mode);
    setAnalysisText("");
    setAnalyzing(true);
    try {
      await streamRepoAnalysis(
        {
          repoKey: repo.key,
          mode: mode === "explain" ? "explain" : "bugs",
          filePath,
          fileContent: content,
        },
        (delta) => setAnalysisText((prev) => prev + delta)
      );
    } catch (err) {
      setAnalysisText(`**Error:** ${err instanceof Error ? err.message : "Analysis failed."}`);
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`File viewer: ${filePath}`}>
      <div
        className="absolute inset-0 bg-slate-950/60 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <aside className="relative w-full max-w-4xl h-full bg-white dark:bg-[#0A0F1E] border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-mono font-semibold text-slate-900 dark:text-white truncate">
              {filePath}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              {language}
              {highlightStart ? ` · Lines ${highlightStart}–${highlightEnd || highlightStart}` : ""}
              {content ? ` · ${lines.length} lines` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={githubFileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Open file on GitHub"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
            <button
              type="button"
              onClick={handleCopy}
              disabled={!content}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-40"
              aria-label="Copy file content"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Close file viewer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Action Strip */}
        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-[#0D1322] flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => runAnalysis("explain")}
            disabled={loading || !content || analyzing}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium text-white bg-gradient-to-r from-indigo-500 to-sky-500 hover:from-indigo-400 hover:to-sky-400 disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Explain File</span>
          </button>
          <button
            type="button"
            onClick={() => runAnalysis("bugs")}
            disabled={loading || !content || analyzing}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Bug className="w-3.5 h-3.5" />
            <span>Check for Bugs</span>
          </button>
          {analyzing && (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 ml-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />
              Analyzing
            </span>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          {analysisMode && (
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 bg-indigo-50/40 dark:bg-indigo-950/20">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {analysisMode === "explain" ? "AI Code Explanation" : "Bug & Quality Review"}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setAnalysisMode(null);
                    setAnalysisText("");
                  }}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
              {analysisText ? (
                <MarkdownRenderer content={analysisText} />
              ) : (
                <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Generating walkthrough...</span>
                </div>
              )}
            </div>
          )}

          {loading ? (
            <div className="h-64 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading file from GitHub...</span>
            </div>
          ) : error ? (
            <div className="p-6 text-sm text-rose-600 dark:text-rose-400">{error}</div>
          ) : (
            <div className="overflow-x-auto bg-slate-950 text-slate-100">
              <table className="w-full font-mono text-[13px] leading-6 border-collapse">
                <tbody>
                  {lines.map((line, i) => {
                    const lineNum = i + 1;
                    const isHighlighted =
                      typeof highlightStart === "number" &&
                      lineNum >= highlightStart &&
                      lineNum <= (highlightEnd ?? highlightStart);
                    return (
                      <tr
                        key={lineNum}
                        className={isHighlighted ? "bg-indigo-500/20" : "hover:bg-white/[0.03]"}
                      >
                        <td className="w-14 select-none text-right pr-4 pl-3 text-slate-500 tabular-nums align-top">
                          {lineNum}
                        </td>
                        <td className="pr-5 whitespace-pre text-slate-200">{line || " "}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
