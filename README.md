# Voosh RAG Chatbot — Backend (Node + Express)

**Features**
- Ingest ~50+ news articles from RSS, scrape article HTML, chunk, embed with **Jina Embeddings v3**, and index in **Qdrant**.
- Chat endpoints:
  - `POST /chat` non-streaming
  - `GET /chat/stream?sessionId=...&message=...` **SSE streaming**
  - `GET /session/:id` fetch history (from **Redis** with TTL)
  - `DELETE /session/:id` clear session
- Caching & performance: Redis per-session history + TTL; collection only created once; chunked retrieval via Qdrant.

## Quickstart

### 1) Prereqs
- Node 18+
- Docker (to run Redis + Qdrant)
- API keys:
  - `JINA_API_KEY` (https://jina.ai/)
  - `GEMINI_API_KEY` (Google AI Studio)

### 2) Run infra
```bash
cd backend
docker compose up -d
```

### 3) Configure
Copy `.env.example` → `.env` and fill keys. Optionally change `RSS_FEEDS`.

### 4) Ingest (one-time or on schedule)
```bash
npm i
npm run ingest
```

### 5) Start API
```bash
npm run start
# Health: http://localhost:3001/health
```

## Endpoints

### `POST /chat`
```json
{
  "sessionId": "optional-uuid",
  "message": "What happened in Europe today?"
}
```
**Response**
```json
{ "sessionId":"...", "answer":"...", "sources":[ { "idx":1, "url":"...", "title":"...", "score":0.89 } ] }
```

### `GET /chat/stream?sessionId=...&message=...`
Server-Sent Events stream. Emits `{type:"chunk", content}` and a final `{type:"done", sources:[...]}`.

### `GET /session/:id`
Returns cached history from Redis. TTL configured by `SESSION_TTL_SECONDS`.

### `DELETE /session/:id`
Clears a session (Redis key).

## Design Decisions
- **Jina Embeddings**: high-quality multilingual embeddings via simple HTTP, no Python runtime.
- **Qdrant**: production-ready vector DB with JS client, fast HNSW ANN.
- **Redis**: per-session list with TTL (`SESSION_TTL_SECONDS`, default 24h). Cache warming tip: run `npm run ingest` on deploy and optionally pre-embed a few frequent queries; store their answers under a special key (e.g., `cache:answer:<hash>`).

## Optional SQL Persistence
You can persist final transcripts in Postgres. Minimal schema:
```sql
create table chats (
  id uuid primary key,
  created_at timestamptz default now()
);
create table messages (
  id uuid primary key,
  chat_id uuid references chats(id),
  role text check (role in ('user','assistant')),
  content text not null,
  ts timestamptz default now()
);
```
Wire it up in `server.js` after answering.

## Cache TTLs & Warming (README requirement)
- **TTLs**: `SESSION_TTL_SECONDS` (default 86400) controls when idle sessions auto-expire.
- **Warming**: On deploy, run `npm run ingest`. Optionally, pre-fetch top RSS feeds and call embeddings once to ensure vector cache is hot in Qdrant. You can also pre-answer FAQ queries and keep them in Redis with a daily refresh job (cron).

## Environment
See `.env.example`.
