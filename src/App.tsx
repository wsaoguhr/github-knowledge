import { useEffect, useState } from "react";
import { ExternalLink, Moon, RefreshCw, Star, Sun } from "lucide-react";
import { ChatPanel } from "./components/ChatPanel.tsx";
import { CodeViewerDrawer } from "./components/CodeViewerDrawer.tsx";
import { FilesPanel } from "./components/FilesPanel.tsx";
import { Header } from "./components/Header.tsx";
import { HowItWorksView } from "./components/HowItWorksView.tsx";
import { InsightsPanel } from "./components/InsightsPanel.tsx";
import { LandingView } from "./components/LandingView.tsx";
import { SearchPanel } from "./components/SearchPanel.tsx";
import { indexRepositoryStream } from "./lib/api.ts";
import type {
  AnalysisMode,
  AppView,
  ChatMessage,
  Citation,
  IndexProgress,
  IndexedRepoState,
  SavedRepoEntry,
} from "./types.ts";

const RECENT_REPOS_KEY = "repolens_recent_repos_v1";
const THEME_KEY = "repolens_theme_v1";

function loadRecentRepos(): SavedRepoEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_REPOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

function saveRecentRepos(items: SavedRepoEntry[]): void {
  try {
    localStorage.setItem(RECENT_REPOS_KEY, JSON.stringify(items.slice(0, 8)));
  } catch {
    // Ignore storage errors
  }
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === "light") return false;
      return true;
    } catch {
      return true;
    }
  });

  const [view, setView] = useState<AppView>("home");
  const [repo, setRepo] = useState<IndexedRepoState | null>(null);
  const [recentRepos, setRecentRepos] = useState<SavedRepoEntry[]>(() => loadRecentRepos());

  const [isIndexing, setIsIndexing] = useState(false);
  const [progress, setProgress] = useState<IndexProgress | null>(null);
  const [indexError, setIndexError] = useState<string | null>(null);

  // Per-repo chat transcripts & analysis reports in client state
  const [chatsByRepo, setChatsByRepo] = useState<Record<string, ChatMessage[]>>({});
  const [reportsByRepo, setReportsByRepo] = useState<
    Record<string, Partial<Record<AnalysisMode, string>>>
  >({});

  // Slide-over file viewer state
  const [viewerFile, setViewerFile] = useState<{
    path: string;
    startLine?: number;
    endLine?: number;
  } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem(THEME_KEY, darkMode ? "dark" : "light");
    } catch {
      // Ignore storage errors
    }
  }, [darkMode]);

  const handleIndexRepo = async (url: string, force = false) => {
    setView("home");
    setIndexError(null);
    setIsIndexing(true);
    setProgress({
      step: "metadata",
      label: "Connecting to GitHub API...",
      percent: 8,
    });

    try {
      const indexed = await indexRepositoryStream(url, force, (p) => setProgress(p));
      setRepo(indexed);
      setViewerFile(null);

      // Update recent repos list
      const entry: SavedRepoEntry = {
        url: indexed.metadata.url,
        fullName: indexed.metadata.fullName,
        language: indexed.metadata.language,
        stars: indexed.metadata.stars,
        lastOpened: new Date().toISOString(),
      };
      setRecentRepos((prev) => {
        const next = [entry, ...prev.filter((r) => r.url !== entry.url)].slice(0, 8);
        saveRecentRepos(next);
        return next;
      });

      setView("chat");
    } catch (err) {
      setIndexError(err instanceof Error ? err.message : "Unable to index repository.");
    } finally {
      setIsIndexing(false);
      setProgress(null);
    }
  };

  const handleNavigate = (next: AppView) => {
    if (next !== "home" && next !== "guide" && !repo) {
      setView("home");
      return;
    }
    setView(next);
  };

  const activeMessages = repo ? chatsByRepo[repo.key] || [] : [];
  const activeReports = repo ? reportsByRepo[repo.key] || {} : {};

  const handleUpdateMessages = (updater: (prev: ChatMessage[]) => ChatMessage[]) => {
    if (!repo) return;
    setChatsByRepo((prev) => ({
      ...prev,
      [repo.key]: updater(prev[repo.key] || []),
    }));
  };

  const handleUpdateReport = (mode: AnalysisMode, content: string) => {
    if (!repo) return;
    setReportsByRepo((prev) => ({
      ...prev,
      [repo.key]: {
        ...(prev[repo.key] || {}),
        [mode]: content,
      },
    }));
  };

  const handleOpenCitation = (citation: Citation) => {
    setViewerFile({
      path: citation.filePath,
      startLine: citation.startLine,
      endLine: citation.endLine,
    });
  };

  const handleOpenFile = (path: string, startLine?: number, endLine?: number) => {
    setViewerFile({ path, startLine, endLine });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F9FC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 transition-colors">
      <Header
        activeView={view}
        hasRepo={Boolean(repo)}
        onNavigate={handleNavigate}
        onOpenImport={() => {
          setIndexError(null);
          setView("home");
        }}
      />

      {/* Compact Active Repository Context Strip */}
      {repo && view !== "home" && (
        <div className="border-b border-slate-200/80 dark:border-slate-800/80 bg-white/70 dark:bg-[#0A0F1E]/80 backdrop-blur-md">
          <div className="max-w-[1440px] mx-auto px-5 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <a
                href={repo.metadata.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-mono font-semibold text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-sky-400 transition-colors truncate"
              >
                <span className="truncate">{repo.metadata.fullName}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-60" />
              </a>
              <span className="hidden lg:inline text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {repo.branch} · {repo.metadata.language} ·{" "}
                <span className="inline-flex items-center gap-1 align-middle">
                  <Star className="w-3 h-3 text-amber-500/90 inline" />
                  {repo.metadata.stars.toLocaleString()}
                </span>{" "}
                · {repo.indexedFilePaths.length} indexed ({repo.chunksCount} chunks)
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Mobile view switcher */}
              <div className="flex md:hidden items-center gap-1 overflow-x-auto mr-1">
                {(["chat", "search", "files", "insights", "guide"] as AppView[]).map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleNavigate(id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize whitespace-nowrap shrink-0 cursor-pointer ${
                      view === id
                        ? "bg-indigo-500 text-white"
                        : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    {id === "guide" ? "Guide" : id}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => handleIndexRepo(repo.metadata.url, true)}
                disabled={isIndexing}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title="Re-fetch and re-index this repository"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isIndexing ? "animate-spin" : ""}`} />
                <span className="hidden sm:inline">Re-index</span>
              </button>

              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
                title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <main className="flex-1">
        {view === "home" && (
          <LandingView
            isIndexing={isIndexing}
            progress={progress}
            error={indexError}
            recentRepos={recentRepos}
            onIndexRepo={(url) => handleIndexRepo(url, false)}
            onOpenGuide={() => setView("guide")}
          />
        )}

        {view === "chat" && repo && (
          <ChatPanel
            repo={repo}
            messages={activeMessages}
            onChangeMessages={handleUpdateMessages}
            onOpenCitation={handleOpenCitation}
          />
        )}

        {view === "search" && repo && (
          <SearchPanel repo={repo} onOpenFile={handleOpenFile} />
        )}

        {view === "files" && repo && (
          <FilesPanel repo={repo} onOpenFile={handleOpenFile} />
        )}

        {view === "insights" && repo && (
          <InsightsPanel
            repo={repo}
            reports={activeReports}
            onUpdateReport={handleUpdateReport}
          />
        )}

        {view === "guide" && (
          <HowItWorksView
            repo={repo}
            onStartImport={() => setView("home")}
          />
        )}
      </main>

      {/* Quiet minimal footer */}
      {view !== "chat" && (
        <footer className="border-t border-slate-200/80 dark:border-slate-800/70 py-6 px-5 sm:px-8">
          <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span>RepoLens · GitHub Knowledge Assistant</span>
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => setView("guide")}
                className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                How It Works
              </button>
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{darkMode ? "Light mode" : "Dark mode"}</span>
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* Slide-over File & Line-Highlight Drawer */}
      {repo && (
        <CodeViewerDrawer
          repo={repo}
          filePath={viewerFile?.path || null}
          highlightStart={viewerFile?.startLine}
          highlightEnd={viewerFile?.endLine}
          onClose={() => setViewerFile(null)}
        />
      )}
    </div>
  );
}
