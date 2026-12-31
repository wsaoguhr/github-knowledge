<div align="center">

# RepoLens — GitHub Knowledge Assistant

**Paste any public GitHub repository URL to index its source code, run real semantic vector search, chat with line-cited answers, detect bugs, generate documentation, and analyze commit history.**

![RepoLens Dark Mode Preview](docs/images/hero-banner.jpg)

</div>

---

## Features

- **Import & Live Indexing**: Paste any `github.com/owner/repo` URL (or try a built-in sample repo) and watch real-time 5-step progress via Server-Sent Events (SSE).
- **Real Vector Semantic Search**: Searches code by meaning using **3072-dimensional vector embeddings** (`gemini-embedding-2`) and hybrid cosine similarity across every indexed chunk.
- **Chat with Your Codebase**: Ask questions in plain English and get streamed Markdown answers grounded in exact file paths, line ranges, and similarity scores. Click any citation to open the file viewer with highlighted lines.
- **Interactive File Explorer**: Browse the full repository file tree, filter by path or indexed status, and open any file on demand with line numbers.
- **AI Code Explanation & Single-File Bug Review**: Inside the file viewer, click **Explain File** or **Check for Bugs** for a focused walkthrough of that exact file.
- **One-Click Repository Insights**:
  - **Architecture Summary**: System pattern, tech stack, module map, data flow, and entry points.
  - **Auto Documentation Generator**: Ready-to-commit Markdown docs with one-click **Copy** and **Download `.md`**.
  - **Bug Detection**: Evidence-backed logic, edge-case, and security findings across indexed source files.
  - **Commit History Analysis**: Summarizes the latest 20 commits (themes, contributors, churn hotspots, and message hygiene).
- **Built-in Step-by-Step Guide**: Includes an interactive **How It Works** tab inside the app walking through all 6 stages of the RAG pipeline.
- **Dark & Light Mode**: Sleek obsidian dark mode with modern gradients by default, plus a seamless light mode toggle saved locally.

---

## How It Works (RAG Pipeline)

![RepoLens 6-Step RAG Pipeline](docs/images/rag-architecture.jpg)

1. **URL Validation & GitHub Ingestion** (`server/github.ts`): Strictly validates `github.com` owner/repo paths and fetches metadata, the recursive Git tree, and the latest 20 commits from the GitHub REST API.
2. **Smart File Prioritization & Download**: Skips lockfiles, binaries, and generated folders (`node_modules`, `dist`, etc.), then downloads up to 30 high-signal files (`README`, manifests, entry points, and evenly spread source modules) using bounded concurrency.
3. **Line-Aware Overlapping Chunking** (`server/rag.ts`): Splits each file into ~110-line overlapping chunks (15-line overlap) preserving `filePath`, `startLine`, `endLine`, and `language`.
4. **Vector Embeddings Generation**: Embeds each chunk individually using `gemini-embedding-2` (8 concurrent workers) to produce distinct **3072-dimensional vectors** stored in a bounded in-memory LRU index (with normalized TF-IDF fallback if embeddings are unavailable).
5. **Semantic Search & Cosine Similarity**: Embeds your natural-language query with the same model and ranks chunks by cosine similarity (88%) blended with lexical token matching (12%) and path-name boost.
6. **Grounded Streaming Generation** (`server.ts`): Sends retrieved code chunks and directory context to `gemini-3.5-flash-lite` via the `@google/genai` Interactions API. Citations stream to the browser before the first Markdown token over SSE.

```mermaid
sequenceDiagram
    participant U as Browser (React)
    participant S as Express Server
    participant G as GitHub REST API
    participant AI as Gemini API

    U->>S: POST /api/repo/index (GitHub URL)
    S->>G: Fetch metadata, git tree, commits & key files
    S->>S: Slice files into overlapping line-aware chunks
    S->>AI: Embed chunks (gemini-embedding-2, 3072-dim)
    S-->>U: SSE progress events -> done (index ready)

    U->>S: POST /api/repo/chat (question)
    S->>AI: Embed query vector
    S->>S: Rank chunks via cosine similarity
    S-->>U: SSE citations (file paths + lines + scores)
    S->>AI: Stream grounded prompt (gemini-3.5-flash-lite)
    S-->>U: SSE delta tokens (live Markdown response)
```

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, `react-markdown`, `remark-gfm` |
| **Backend** | Node.js, Express.js (`server.ts`), Server-Sent Events (SSE) |
| **AI & Embeddings** | `@google/genai` (`gemini-3.5-flash-lite` for chat/analysis, `gemini-embedding-2` for vectors) |
| **Retrieval Engine** | In-memory LRU vector store (up to 10 repos), hybrid cosine + TF-IDF scoring |
| **External API** | GitHub REST API v3 & `raw.githubusercontent.com` |
| **Local Persistence** | Browser `localStorage` (recent repositories & theme preference) |

---

## Project Structure

```text
├── docs/images/                # README preview banner and architecture diagram
├── server/
│   ├── gemini.ts               # Shared @google/genai client & error mapping
│   ├── github.ts               # Strict GitHub URL validation, API & raw fetcher
│   └── rag.ts                  # Overlapping chunker, embeddings & vector search
├── src/
│   ├── components/
│   │   ├── ChatPanel.tsx       # Streaming RAG chat & clickable source citations
│   │   ├── CodeViewerDrawer.tsx# Line-numbered file viewer, Explain & Bug Check
│   │   ├── FilesPanel.tsx      # Searchable repository tree explorer
│   │   ├── Header.tsx          # Minimal 3-zone top navigation bar
│   │   ├── HowItWorksView.tsx  # Interactive 6-step pipeline walkthrough
│   │   ├── InsightsPanel.tsx   # Architecture, Docs, Bugs & Commit reports
│   │   ├── LandingView.tsx     # Hero URL importer, live progress & samples
│   │   └── MarkdownRenderer.tsx# Safe Markdown renderer with copyable code blocks
│   ├── lib/api.ts              # SSE client helpers for backend routes
│   ├── types.ts                # Shared frontend TypeScript interfaces
│   ├── App.tsx                 # Main app shell & workspace state
│   ├── index.css               # Tailwind v4 setup, fonts & gradient utilities
│   └── main.tsx                # React entry point
├── server.ts                   # Express server + Vite dev middleware + API routes
├── .env.example                # Environment variable template (no secrets)
└── package.json
```

---

## Getting Started Locally

### Prerequisites

- **Node.js** 20+ (22+ recommended)
- A **Gemini API key** (configured in `.env`)
- *(Optional)* A **GitHub Personal Access Token** to raise GitHub API rate limits

### Installation & Setup

1. **Clone the repository**
   ```bash
   git clone <your-repo-url>
   cd <repo-folder>
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```
   Open `.env` and add your keys:
   ```env
   GEMINI_API_KEY="your_gemini_api_key_here"
   GITHUB_TOKEN="" # optional, for higher GitHub rate limits
   ```

4. **Start the development server**
   ```bash
   npm run dev
   ```
   Open **`http://localhost:3000`** in your browser.

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts Express + Vite full-stack dev server on port 3000 |
| `npm run build` | Builds the production frontend bundle into `dist/` |
| `npm run start` | Runs the production server (`node server.ts`) |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`) |

---

## API Reference

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Simple health check |
| `GET` | `/api/repos` | Lists currently cached repository indexes |
| `POST` | `/api/repo/index` | Streams 5-step GitHub indexing & embedding progress via SSE |
| `GET` | `/api/repo/file` | Fetches single file content (`owner`, `repo`, `branch`, `path`) |
| `POST` | `/api/repo/search` | Semantic vector cosine search over indexed chunks |
| `POST` | `/api/repo/chat` | Streams RAG answers with citations via SSE |
| `POST` | `/api/repo/analyze` | Streams `architecture`, `docs`, `bugs`, `commits`, or `explain` reports via SSE |

---

## Security & Safeguards

- **Server-side API keys**: `GEMINI_API_KEY` and optional `GITHUB_TOKEN` stay strictly on the backend and are never exposed to the browser.
- **Strict host & path validation**: Outbound fetches are restricted exclusively to `api.github.com` and `raw.githubusercontent.com` with path-traversal protection.
- **Safe rendering**: All AI-generated Markdown and links are rendered safely through React with `http:` / `https:` URL protocol filtering.

---

## License

Apache-2.0
