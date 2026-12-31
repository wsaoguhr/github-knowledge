import { useState } from "react";
import {
  BookOpen,
  Bug,
  Check,
  Copy,
  Download,
  ExternalLink,
  GitCommitHorizontal,
  Layers,
  Loader2,
  Play,
} from "lucide-react";
import { streamRepoAnalysis } from "../lib/api.ts";
import type { AnalysisMode, IndexedRepoState } from "../types.ts";
import { MarkdownRenderer } from "./MarkdownRenderer.tsx";

interface InsightsPanelProps {
  repo: IndexedRepoState;
  reports: Partial<Record<AnalysisMode, string>>;
  onUpdateReport: (mode: AnalysisMode, content: string) => void;
}

const INSIGHT_TABS: Array<{
  id: Exclude<AnalysisMode, "explain">;
  label: string;
  desc: string;
  icon: typeof Layers;
}> = [
  {
    id: "architecture",
    label: "Architecture",
    desc: "Map system design, modules, tech stack, entry points, and core data flow.",
    icon: Layers,
  },
  {
    id: "docs",
    label: "Auto Docs",
    desc: "Generate copy-ready Markdown documentation covering setup, layout, and APIs.",
    icon: BookOpen,
  },
  {
    id: "bugs",
    label: "Bug Detection",
    desc: "Review indexed code files for real logic flaws, edge cases, and security risks.",
    icon: Bug,
  },
  {
    id: "commits",
    label: "Commit History",
    desc: "Analyze the latest 20 commits for focus themes, contributor cadence, and churn.",
    icon: GitCommitHorizontal,
  },
];

export function InsightsPanel({ repo, reports, onUpdateReport }: InsightsPanelProps) {
  const [activeTab, setActiveTab] = useState<Exclude<AnalysisMode, "explain">>("architecture");
  const [loadingTab, setLoadingTab] = useState<Exclude<AnalysisMode, "explain"> | null>(null);
  const [copied, setCopied] = useState(false);

  const currentTabMeta = INSIGHT_TABS.find((t) => t.id === activeTab)!;
  const currentContent = reports[activeTab] || "";
  const isGenerating = loadingTab === activeTab;

  const generateReport = async (tab: Exclude<AnalysisMode, "explain">) => {
    if (loadingTab) return;
    setLoadingTab(tab);
    onUpdateReport(tab, "");
    let acc = "";
    try {
      await streamRepoAnalysis(
        { repoKey: repo.key, mode: tab },
        (delta) => {
          acc += delta;
          onUpdateReport(tab, acc);
        }
      );
    } catch (err) {
      onUpdateReport(
        tab,
        `**Generation failed:** ${err instanceof Error ? err.message : "Unknown error."}`
      );
    } finally {
      setLoadingTab(null);
    }
  };

  const handleCopy = async () => {
    if (!currentContent) return;
    try {
      await navigator.clipboard.writeText(currentContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownload = () => {
    if (!currentContent) return;
    const blob = new Blob([currentContent], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${repo.metadata.repo}-${activeTab}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-8 sm:py-10">
      <div className="mb-6">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          AI Repository Insights
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          Generate structured engineering reports grounded in the live source files and commits of{" "}
          <span className="font-mono text-slate-900 dark:text-slate-200">{repo.metadata.fullName}</span>.
        </p>
      </div>

      {/* Segmented Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-fit mb-6">
        {INSIGHT_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Action Banner */}
      <div className="p-5 rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            {currentTabMeta.label} Report
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            {currentTabMeta.desc}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {currentContent && !isGenerating && (
            <>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .md</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => generateReport(activeTab)}
            disabled={loadingTab !== null}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white bg-gradient-to-r from-indigo-500 to-sky-500 hover:from-indigo-400 hover:to-sky-400 disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Generating</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{currentContent ? "Regenerate" : "Generate Report"}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Report Content */}
      {currentContent ? (
        <article className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800">
          <MarkdownRenderer content={currentContent} />
        </article>
      ) : isGenerating ? (
        <div className="p-12 rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800 flex items-center justify-center gap-2.5 text-sm text-slate-500 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
          <span>Reading repository context and writing report...</span>
        </div>
      ) : (
        <div className="p-12 rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Click <strong>Generate Report</strong> above to analyze this repository.
          </p>
        </div>
      )}

      {/* Real recent commit log displayed inside Commit History tab */}
      {activeTab === "commits" && repo.commits.length > 0 && (
        <div className="mt-8">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
            Latest {repo.commits.length} Commits on <span className="font-mono">{repo.branch}</span>
          </h3>
          <div className="overflow-hidden rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/70">
            {repo.commits.map((c) => (
              <div key={c.sha} className="px-4 py-3 flex items-center justify-between gap-4 text-sm">
                <div className="min-w-0">
                  <p className="text-slate-900 dark:text-slate-100 truncate">{c.message}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                    {c.author} · {c.date ? c.date.slice(0, 10) : "Unknown date"}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs font-mono text-indigo-600 dark:text-sky-400">{c.sha}</span>
                  {c.url && (
                    <a
                      href={c.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
                      aria-label={`View commit ${c.sha} on GitHub`}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
