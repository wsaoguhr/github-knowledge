import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowUp, FileCode2, Loader2, RotateCcw, Square } from "lucide-react";
import { streamRepoChat } from "../lib/api.ts";
import type { ChatMessage, Citation, IndexedRepoState } from "../types.ts";
import { MarkdownRenderer } from "./MarkdownRenderer.tsx";

interface ChatPanelProps {
  repo: IndexedRepoState;
  messages: ChatMessage[];
  onChangeMessages: (updater: (prev: ChatMessage[]) => ChatMessage[]) => void;
  onOpenCitation: (citation: Citation) => void;
}

const STARTER_PROMPTS = [
  "Give me a clear overview of how this codebase is organized and where execution starts.",
  "What are the main modules, classes, or exports and how do they interact?",
  "Trace the core data flow from user input to output with exact file paths.",
  "Are there any potential bugs, edge cases, or performance bottlenecks in the indexed files?",
];

export function ChatPanel({
  repo,
  messages,
  onChangeMessages,
  onOpenCitation,
}: ChatPanelProps) {
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isStreaming]);

  const stopStreaming = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
  };

  const sendMessage = async (rawPrompt: string) => {
    const prompt = rawPrompt.trim();
    if (!prompt || isStreaming) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content: prompt,
      timestamp: new Date().toISOString(),
    };
    const assistantId = `a_${Date.now() + 1}`;
    const placeholderMsg: ChatMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      timestamp: new Date().toISOString(),
    };

    const historySnapshot = messages
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    onChangeMessages((prev) => [...prev, userMsg, placeholderMsg]);
    setInput("");
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamRepoChat(
        {
          repoKey: repo.key,
          message: prompt,
          history: historySnapshot,
        },
        {
          onCitations: (citations, mode) => {
            onChangeMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, citations, retrievalMode: mode }
                  : m
              )
            );
          },
          onDelta: (text) => {
            onChangeMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + text }
                  : m
              )
            );
          },
        },
        controller.signal
      );
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        const message = err instanceof Error ? err.message : "Failed to generate answer.";
        onChangeMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: m.content || `**Unable to answer:** ${message}` }
              : m
          )
        );
      }
    } finally {
      onChangeMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId && !m.content.trim()
            ? { ...m, content: "**No response received.** Please try asking again." }
            : m
        )
      );
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] min-h-[540px]">
      {/* Chat Transcript */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
        <div className="max-w-3xl mx-auto space-y-6">
          {messages.length === 0 ? (
            <div className="py-10 sm:py-16">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                Ask anything about{" "}
                <span className="gradient-text font-mono text-[0.9em]">
                  {repo.metadata.fullName}
                </span>
              </h2>
              <p className="mt-2.5 text-sm sm:text-base text-slate-600 dark:text-slate-400">
                Indexed {repo.indexedFilePaths.length} source files into {repo.chunksCount} searchable code chunks using{" "}
                {repo.retrievalMode === "vector"
                  ? `vector embeddings (${repo.embeddingDims} dimensions)`
                  : "lexical term matching"}.
                Every answer cites the retrieved files and line ranges.
              </p>

              <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {STARTER_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendMessage(q)}
                    className="text-left p-4 rounded-xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800 hover:border-indigo-400/60 dark:hover:border-indigo-500/50 text-sm text-slate-700 dark:text-slate-300 leading-relaxed transition-colors cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              if (msg.role === "user") {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] px-4 py-3 rounded-2xl bg-gradient-to-r from-indigo-500 to-blue-500 text-white text-[15px] leading-relaxed shadow-sm shadow-indigo-500/15">
                      {msg.content}
                    </div>
                  </div>
                );
              }

              return (
                <article
                  key={msg.id}
                  className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800/90"
                >
                  {msg.content ? (
                    <MarkdownRenderer content={msg.content} />
                  ) : (
                    <div className="flex items-center gap-2.5 text-sm text-slate-500 dark:text-slate-400">
                      <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
                      <span>Searching indexed chunks and drafting answer...</span>
                    </div>
                  )}

                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800/80">
                      <div className="flex items-center justify-between gap-2 mb-2.5">
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          Retrieved Sources ({msg.retrievalMode === "vector" ? "Semantic Vector Match" : "Lexical Match"})
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {msg.citations.slice(0, 6).map((c, idx) => (
                          <button
                            key={`${c.filePath}_${c.startLine}_${idx}`}
                            type="button"
                            onClick={() => onOpenCitation(c)}
                            className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#080D18] border border-slate-200/80 dark:border-slate-800/80 hover:border-indigo-400/60 dark:hover:border-sky-500/50 text-left transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <FileCode2 className="w-3.5 h-3.5 text-indigo-500 dark:text-sky-400 shrink-0" />
                              <span className="text-xs font-mono text-slate-800 dark:text-slate-200 truncate">
                                {c.filePath}
                              </span>
                            </div>
                            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                              L{c.startLine}-{c.endLine} · {Math.round(c.score * 100)}%
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
          <div ref={endRef} />
        </div>
      </div>

      {/* Composer */}
      <div className="border-t border-slate-200 dark:border-slate-800/80 bg-[#F7F9FC]/90 dark:bg-[#070B14]/90 backdrop-blur-md px-4 sm:px-8 py-4">
        <form onSubmit={handleSubmit} className="max-w-3xl mx-auto">
          <div className="flex items-end gap-2 p-2 rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800 focus-within:border-indigo-500/70 transition-colors">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={1}
              placeholder="Ask about architecture, functions, bugs, or setup..."
              aria-label="Ask a question about this repository"
              className="flex-1 max-h-36 min-h-[40px] px-3 py-2 bg-transparent text-[15px] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 resize-none focus:outline-none leading-6"
            />
            {messages.length > 0 && !isStreaming && (
              <button
                type="button"
                onClick={() => onChangeMessages(() => [])}
                className="p-2.5 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                aria-label="Clear conversation"
                title="Clear conversation"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
            {isStreaming ? (
              <button
                type="button"
                onClick={stopStreaming}
                className="w-10 h-10 rounded-xl bg-rose-500 hover:bg-rose-400 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                aria-label="Stop generating"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="w-10 h-10 rounded-xl bg-gradient-to-r from-indigo-500 to-sky-500 hover:from-indigo-400 hover:to-sky-400 text-white flex items-center justify-center disabled:opacity-40 transition-all cursor-pointer shrink-0"
                aria-label="Send question"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
