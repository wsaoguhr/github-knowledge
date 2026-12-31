import type { AppView } from "../types.ts";

interface HeaderProps {
  activeView: AppView;
  hasRepo: boolean;
  onNavigate: (view: AppView) => void;
  onOpenImport: () => void;
}

export function Header({ activeView, hasRepo, onNavigate, onOpenImport }: HeaderProps) {
  const navItems: Array<{ id: AppView; label: string; requiresRepo?: boolean }> = [
    { id: "chat", label: "Chat", requiresRepo: true },
    { id: "search", label: "Search", requiresRepo: true },
    { id: "files", label: "Files", requiresRepo: true },
    { id: "insights", label: "Insights", requiresRepo: true },
    { id: "guide", label: "How It Works" },
  ];

  return (
    <header className="sticky top-0 z-40 h-16 border-b border-slate-200/80 dark:border-slate-800/80 bg-[#F7F9FC]/85 dark:bg-[#070B14]/85 backdrop-blur-xl">
      <div className="max-w-[1440px] mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand wordmark */}
        <button
          type="button"
          onClick={() => onNavigate("home")}
          className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-md"
        >
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500 via-blue-500 to-cyan-400 flex items-center justify-center shadow-sm shadow-indigo-500/25"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4 text-white" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="6" />
              <path d="M20 20l-4.2-4.2" />
              <path d="M9 11h4" />
            </svg>
          </span>
          RepoLens
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
          {navItems
            .filter((item) => !item.requiresRepo || hasRepo)
            .map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded ${
                    isActive
                      ? "text-slate-900 dark:text-white"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute -bottom-[19px] left-0 right-0 h-[2px] rounded-full bg-gradient-to-r from-indigo-500 via-sky-500 to-violet-500"
                    />
                  )}
                </button>
              );
            })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onOpenImport}
            className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-gradient-to-r from-indigo-500 via-blue-500 to-sky-500 hover:from-indigo-400 hover:via-blue-400 hover:to-sky-400 shadow-sm shadow-indigo-500/20 transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            {hasRepo ? "Switch Repo" : "Import Repo"}
          </button>
        </div>
      </div>
    </header>
  );
}
