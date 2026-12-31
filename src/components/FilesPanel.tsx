import { useMemo, useState } from "react";
import { FileCode2, Folder, Search } from "lucide-react";
import type { IndexedRepoState } from "../types.ts";

interface FilesPanelProps {
  repo: IndexedRepoState;
  onOpenFile: (path: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function FilesPanel({ repo, onOpenFile }: FilesPanelProps) {
  const [filter, setFilter] = useState("");
  const [scope, setScope] = useState<"all" | "indexed">("all");

  const indexedSet = useMemo(
    () => new Set(repo.indexedFilePaths),
    [repo.indexedFilePaths]
  );

  const filesOnly = useMemo(
    () => repo.tree.filter((n) => n.type === "blob"),
    [repo.tree]
  );

  const filteredFiles = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return filesOnly
      .filter((node) => (scope === "indexed" ? indexedSet.has(node.path) : true))
      .filter((node) => (!q ? true : node.path.toLowerCase().includes(q)))
      .slice(0, 300);
  }, [filesOnly, scope, filter, indexedSet]);

  const folderCount = useMemo(
    () => repo.tree.filter((n) => n.type === "tree").length,
    [repo.tree]
  );

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-8 sm:py-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            File Explorer
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            {filesOnly.length.toLocaleString()} files · {folderCount.toLocaleString()} folders · {repo.indexedFilePaths.length} embedded for RAG
          </p>
        </div>

        {/* Segmented Interactive Filter */}
        <div className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setScope("all")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              scope === "all"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            All Files
          </button>
          <button
            type="button"
            onClick={() => setScope("indexed")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              scope === "indexed"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            Indexed Only ({repo.indexedFilePaths.length})
          </button>
        </div>
      </div>

      {/* Filter Input */}
      <div className="relative mb-5">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter by filename or directory path..."
          aria-label="Filter repository files"
          className="w-full h-11 pl-10 pr-4 rounded-xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800 text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-indigo-500/70 transition-colors"
        />
      </div>

      {/* Dense, clean file table */}
      <div className="overflow-hidden rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800">
        {filteredFiles.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            No files match your current filter.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70 max-h-[600px] overflow-y-auto">
            {filteredFiles.map((node) => {
              const isIndexed = indexedSet.has(node.path);
              const slashIdx = node.path.lastIndexOf("/");
              const dir = slashIdx > -1 ? node.path.slice(0, slashIdx + 1) : "";
              const fileName = slashIdx > -1 ? node.path.slice(slashIdx + 1) : node.path;

              return (
                <button
                  key={node.path}
                  type="button"
                  onClick={() => onOpenFile(node.path)}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isIndexed ? (
                      <FileCode2 className="w-4 h-4 text-indigo-500 dark:text-sky-400 shrink-0" />
                    ) : (
                      <Folder className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                    )}
                    <span className="text-[13px] font-mono truncate">
                      {dir && (
                        <span className="text-slate-400 dark:text-slate-500">{dir}</span>
                      )}
                      <span className="text-slate-900 dark:text-slate-100 font-medium">
                        {fileName}
                      </span>
                    </span>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                    <span className="hidden sm:inline">
                      {isIndexed ? "Indexed" : "On-demand"}
                    </span>
                    <span className="w-16 text-right">{formatBytes(node.size)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
