export interface RepoMetadata {
  owner: string;
  repo: string;
  fullName: string;
  description: string;
  url: string;
  defaultBranch: string;
  language: string;
  stars: number;
  forks: number;
  openIssues: number;
  watchers: number;
  sizeKb: number;
  license: string | null;
  topics: string[];
  updatedAt: string;
  avatarUrl: string;
}

export interface TreeNode {
  path: string;
  type: "blob" | "tree";
  size: number;
}

export interface CommitSummary {
  sha: string;
  message: string;
  author: string;
  date: string;
  url: string;
}

export interface IndexedRepoState {
  key: string;
  metadata: RepoMetadata;
  branch: string;
  tree: TreeNode[];
  commits: CommitSummary[];
  indexedFilePaths: string[];
  chunksCount: number;
  retrievalMode: "vector" | "lexical";
  embeddingDims: number;
  indexedAt: string;
  cached?: boolean;
}

export interface IndexProgress {
  step: "metadata" | "tree" | "files" | "chunking" | "embedding";
  label: string;
  percent: number;
}

export interface Citation {
  filePath: string;
  startLine: number;
  endLine: number;
  score: number;
  language: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  retrievalMode?: "vector" | "lexical";
  timestamp: string;
}

export interface SearchMatch {
  id: string;
  filePath: string;
  startLine: number;
  endLine: number;
  language: string;
  content: string;
  score: number;
  retrievalMode: "vector" | "lexical";
}

export type AppView = "home" | "chat" | "search" | "insights" | "files" | "guide";
export type AnalysisMode = "architecture" | "docs" | "bugs" | "commits" | "explain";

export interface SavedRepoEntry {
  url: string;
  fullName: string;
  language: string;
  stars: number;
  lastOpened: string;
}
