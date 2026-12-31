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

export interface DownloadedFile {
  path: string;
  language: string;
  content: string;
  size: number;
}

const VALID_SEGMENT = /^[a-zA-Z0-9._-]+$/;

const IGNORED_DIRS = [
  "node_modules/",
  ".git/",
  "dist/",
  "build/",
  ".next/",
  "out/",
  "coverage/",
  "vendor/",
  "__pycache__/",
  ".venv/",
  "venv/",
  "target/",
  "bin/",
  "obj/",
  ".idea/",
  ".vscode/",
  "public/assets/",
  "assets/images/",
];

const IGNORED_FILENAMES = new Set([
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lock",
  "bun.lockb",
  "composer.lock",
  "cargo.lock",
  "poetry.lock",
  "pipfile.lock",
  ".ds_store",
]);

const TEXT_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".py",
  ".go",
  ".rs",
  ".java",
  ".kt",
  ".rb",
  ".php",
  ".cs",
  ".cpp",
  ".cc",
  ".c",
  ".h",
  ".hpp",
  ".swift",
  ".md",
  ".mdx",
  ".txt",
  ".json",
  ".yaml",
  ".yml",
  ".toml",
  ".sql",
  ".prisma",
  ".graphql",
  ".gql",
  ".html",
  ".css",
  ".scss",
  ".sh",
  ".dockerfile",
  ".env.example",
  ".vue",
  ".svelte",
  ".astro",
]);

export function parseGitHubUrl(raw: string): { owner: string; repo: string; branch?: string } {
  const input = (raw || "").trim();
  if (!input) {
    throw new Error("Please enter a GitHub repository URL or owner/repo.");
  }

  let pathname = "";
  if (/^https?:\/\//i.test(input)) {
    let parsed: URL;
    try {
      parsed = new URL(input);
    } catch {
      throw new Error("Invalid URL format. Example: https://github.com/facebook/react");
    }
    if (parsed.hostname !== "github.com" && parsed.hostname !== "www.github.com") {
      throw new Error("Only github.com repository URLs are supported.");
    }
    pathname = parsed.pathname;
  } else if (input.startsWith("github.com/")) {
    pathname = input.slice("github.com".length);
  } else {
    pathname = "/" + input;
  }

  const parts = pathname
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length < 2) {
    throw new Error("Repository path must include owner and repo name (e.g. vercel/next.js).");
  }

  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, "");

  if (!VALID_SEGMENT.test(owner) || !VALID_SEGMENT.test(repo) || owner === ".." || repo === "..") {
    throw new Error("Invalid GitHub owner or repository name.");
  }

  let branch: string | undefined;
  if (parts[2] === "tree" && parts[3]) {
    const candidate = parts.slice(3).join("/");
    if (!candidate.includes("..") && /^[a-zA-Z0-9._\-/]+$/.test(candidate)) {
      branch = candidate;
    }
  }

  return { owner, repo, branch };
}

function getGitHubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "RepoLens-Knowledge-Assistant",
  };
  if (process.env.GITHUB_TOKEN && process.env.GITHUB_TOKEN.trim()) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN.trim()}`;
  }
  return headers;
}

export function detectLanguage(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith("dockerfile")) return "dockerfile";
  if (lower.endsWith("makefile")) return "makefile";
  const ext = lower.includes(".") ? lower.slice(lower.lastIndexOf(".")) : "";
  const map: Record<string, string> = {
    ".ts": "typescript",
    ".tsx": "tsx",
    ".js": "javascript",
    ".jsx": "jsx",
    ".mjs": "javascript",
    ".cjs": "javascript",
    ".py": "python",
    ".go": "go",
    ".rs": "rust",
    ".java": "java",
    ".kt": "kotlin",
    ".rb": "ruby",
    ".php": "php",
    ".cs": "csharp",
    ".cpp": "cpp",
    ".c": "c",
    ".h": "c",
    ".swift": "swift",
    ".md": "markdown",
    ".mdx": "markdown",
    ".json": "json",
    ".yaml": "yaml",
    ".yml": "yaml",
    ".toml": "toml",
    ".sql": "sql",
    ".prisma": "prisma",
    ".graphql": "graphql",
    ".html": "html",
    ".css": "css",
    ".scss": "scss",
    ".sh": "bash",
    ".vue": "vue",
    ".svelte": "svelte",
  };
  return map[ext] || "text";
}

function isIndexableTextFile(path: string, size: number): boolean {
  if (size <= 0 || size > 120_000) return false;
  const lower = path.toLowerCase();
  if (IGNORED_DIRS.some((dir) => lower.startsWith(dir) || lower.includes("/" + dir))) {
    return false;
  }
  const filename = lower.split("/").pop() || lower;
  if (IGNORED_FILENAMES.has(filename)) return false;
  if (filename.endsWith(".min.js") || filename.endsWith(".min.css") || filename.endsWith(".map")) {
    return false;
  }
  if (filename === "dockerfile" || filename === "makefile" || filename === "readme") return true;
  const dotIdx = filename.lastIndexOf(".");
  if (dotIdx === -1) return false;
  const ext = filename.slice(dotIdx);
  return TEXT_EXTENSIONS.has(ext);
}

function filePriorityScore(path: string): number {
  const lower = path.toLowerCase();
  const depth = lower.split("/").length - 1;
  const filename = lower.split("/").pop() || lower;

  if (filename === "readme.md" || filename === "readme.mdx" || filename === "readme") return 1000;
  if (filename === "package.json" || filename === "pyproject.toml" || filename === "cargo.toml" || filename === "go.mod") return 950;
  if (filename === "docker-compose.yml" || filename === "dockerfile" || filename === "schema.prisma") return 880;
  if (/(^|\/)(index|main|app|server|route|layout|cli|config)\.(ts|tsx|js|jsx|py|go|rs|java)$/.test(lower)) {
    return 840 - depth * 25;
  }
  if (lower.includes("architecture") || lower.includes("contributing")) return 800;
  if (/\.(ts|tsx|js|jsx|py|go|rs|java|rb|cs|php|swift|kt|prisma|sql|graphql)$/.test(lower)) {
    if (lower.includes(".test.") || lower.includes(".spec.") || lower.includes("__tests__")) {
      return 320 - depth * 15;
    }
    return 650 - depth * 35;
  }
  if (/\.(md|yml|yaml|toml|json)$/.test(lower)) {
    return 460 - depth * 25;
  }
  return 200 - depth * 20;
}

export async function fetchGitHubMetadata(owner: string, repo: string): Promise<RepoMetadata> {
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const res = await fetch(url, { headers: getGitHubHeaders(), signal: AbortSignal.timeout(15000) });

  if (res.status === 404) {
    throw new Error(`Repository "${owner}/${repo}" was not found or is private.`);
  }
  if (res.status === 403) {
    const remaining = res.headers.get("x-ratelimit-remaining");
    if (remaining === "0") {
      throw new Error("GitHub API rate limit reached. Try again later or add GITHUB_TOKEN in Settings > Secrets.");
    }
    throw new Error("GitHub API access denied for this repository.");
  }
  if (!res.ok) {
    throw new Error(`GitHub API error (${res.status}) while loading repository metadata.`);
  }

  const data = (await res.json()) as {
    full_name: string;
    description: string | null;
    html_url: string;
    default_branch: string;
    language: string | null;
    stargazers_count: number;
    forks_count: number;
    open_issues_count: number;
    watchers_count: number;
    size: number;
    license?: { spdx_id?: string | null; name?: string | null } | null;
    topics?: string[];
    updated_at: string;
    owner?: { avatar_url?: string };
  };

  return {
    owner,
    repo,
    fullName: data.full_name,
    description: data.description || "No description provided.",
    url: data.html_url,
    defaultBranch: data.default_branch || "main",
    language: data.language || "Mixed",
    stars: data.stargazers_count || 0,
    forks: data.forks_count || 0,
    openIssues: data.open_issues_count || 0,
    watchers: data.watchers_count || 0,
    sizeKb: data.size || 0,
    license: data.license?.spdx_id && data.license.spdx_id !== "NOASSERTION" ? data.license.spdx_id : data.license?.name || null,
    topics: Array.isArray(data.topics) ? data.topics.slice(0, 8) : [],
    updatedAt: data.updated_at,
    avatarUrl: data.owner?.avatar_url || "",
  };
}

export async function fetchGitHubTree(owner: string, repo: string, branch: string): Promise<TreeNode[]> {
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`;
  const res = await fetch(url, { headers: getGitHubHeaders(), signal: AbortSignal.timeout(15000) });
  if (!res.ok) {
    throw new Error(`Unable to fetch repository file tree for branch "${branch}" (${res.status}).`);
  }
  const data = (await res.json()) as {
    tree?: Array<{ path?: string; type?: string; size?: number }>;
  };

  const nodes: TreeNode[] = [];
  for (const item of data.tree || []) {
    if (!item.path || (item.type !== "blob" && item.type !== "tree")) continue;
    if (IGNORED_DIRS.some((d) => item.path!.toLowerCase().startsWith(d) || item.path!.toLowerCase().includes("/" + d))) {
      continue;
    }
    nodes.push({
      path: item.path,
      type: item.type,
      size: item.size || 0,
    });
  }
  return nodes.slice(0, 2500);
}

export async function fetchGitHubCommits(owner: string, repo: string, branch: string): Promise<CommitSummary[]> {
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?sha=${encodeURIComponent(branch)}&per_page=20`;
  const res = await fetch(url, { headers: getGitHubHeaders(), signal: AbortSignal.timeout(15000) });
  if (!res.ok) {
    return [];
  }
  const list = (await res.json()) as Array<{
    sha?: string;
    html_url?: string;
    commit?: {
      message?: string;
      author?: { name?: string; date?: string };
    };
    author?: { login?: string } | null;
  }>;

  if (!Array.isArray(list)) return [];
  return list.map((c) => ({
    sha: (c.sha || "").slice(0, 7),
    message: (c.commit?.message || "").split("\n")[0].slice(0, 140),
    author: c.author?.login || c.commit?.author?.name || "Unknown",
    date: c.commit?.author?.date || "",
    url: c.html_url || "",
  }));
}

export function selectKeyFiles(tree: TreeNode[], limit = 30): TreeNode[] {
  const candidates = tree
    .filter((n) => n.type === "blob" && isIndexableTextFile(n.path, n.size))
    .map((n) => ({ node: n, score: filePriorityScore(n.path) }))
    .sort((a, b) => b.score - a.score || a.node.path.localeCompare(b.node.path));

  // Keep top high-priority files while ensuring directory diversity
  const selected: TreeNode[] = [];
  const dirCounts = new Map<string, number>();

  for (const item of candidates) {
    if (selected.length >= limit) break;
    const topDir = item.node.path.includes("/") ? item.node.path.split("/").slice(0, 2).join("/") : "_root";
    const count = dirCounts.get(topDir) || 0;
    if (item.score < 850 && count >= 5) continue;
    selected.push(item.node);
    dirCounts.set(topDir, count + 1);
  }

  return selected;
}

export function validateRelativeRepoPath(filePath: string): string {
  const cleaned = (filePath || "").trim().replace(/^\/+/, "");
  if (!cleaned || cleaned.includes("..") || cleaned.includes("\\") || cleaned.length > 500) {
    throw new Error("Invalid file path.");
  }
  return cleaned;
}

export async function fetchRawFileContent(
  owner: string,
  repo: string,
  branch: string,
  filePath: string,
  maxChars = 24000
): Promise<string> {
  const safePath = validateRelativeRepoPath(filePath);
  const encodedPath = safePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const url = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${encodedPath}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "RepoLens-Knowledge-Assistant" },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    throw new Error(`Unable to read "${safePath}" from GitHub (${res.status}).`);
  }
  const text = await res.text();
  // Reject likely binary content
  if (text.includes("\u0000")) {
    throw new Error("Binary files cannot be displayed as text.");
  }
  return text.length > maxChars ? text.slice(0, maxChars) + "\n\n... [truncated for display]" : text;
}

export async function downloadSelectedFiles(
  owner: string,
  repo: string,
  branch: string,
  files: TreeNode[],
  concurrency = 6
): Promise<DownloadedFile[]> {
  const results: DownloadedFile[] = [];
  let cursor = 0;

  async function worker() {
    while (cursor < files.length) {
      const idx = cursor++;
      const node = files[idx];
      try {
        const content = await fetchRawFileContent(owner, repo, branch, node.path, 20000);
        if (content.trim().length > 0) {
          results.push({
            path: node.path,
            language: detectLanguage(node.path),
            content,
            size: content.length,
          });
        }
      } catch {
        // Skip unreadable or binary files quietly during batch indexing
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, files.length) }, () => worker());
  await Promise.all(workers);
  return results;
}
