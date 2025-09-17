import "dotenv/config.js";
import express from "express";
import cors from "cors";
import { randomUUID } from "node:crypto";
import { embedTexts } from "./embed.js";
import { search } from "./vector.js";
import { answerWithGemini } from "./gemini.js";
import { pushMessage, getHistory, clearSession } from "./redis.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

function ensureSessionId(req) {
  const sid = req.body.sessionId || req.query.sessionId;
  return sid || randomUUID();
}

function buildPrompt(query, contexts) {
  const ctx = contexts.map((c, i) => `[#${i+1} score=${c.score.toFixed(3)}] ${c.payload.chunk}\n(source: ${c.payload.url})`).join("\n\n");
  return `You are a news QA assistant. Answer the user's question strictly using the CONTEXT. Cite sources inline like [#1], [#2] when used. Be concise and neutral. If unsure, say you don't know.\n\nCONTEXT:\n${ctx}\n\nUSER QUESTION: ${query}\n\nFINAL ANSWER:`;
}

// Simple non-streaming chat endpoint
app.post("/chat", async (req, res) => {
  try {
    const { message } = req.body;
    const sessionId = ensureSessionId(req);
    if (!message) return res.status(400).json({ error: "message is required" });

    // 1) embed query & retrieve
    const [queryVec] = await embedTexts([message]);
    const topK = Number(process.env.TOP_K || 5);
    const hits = await search(queryVec, topK);
    const prompt = buildPrompt(message, hits);

    // 2) LLM
    const answer = await answerWithGemini(prompt);

    // 3) Save to Redis
    await pushMessage(sessionId, "user", message);
    await pushMessage(sessionId, "assistant", answer);

    res.json({ sessionId, answer, sources: hits.map((h, i) => ({ idx: i+1, url: h.payload.url, title: h.payload.article_title, score: h.score })) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// SSE streaming (tokenize server-side and emit progressively)
app.get("/chat/stream", async (req, res) => {
  try {
    const message = req.query.message;
    const sessionId = ensureSessionId(req);
    if (!message) return res.status(400).end();

    // headers
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    });

    const [queryVec] = await embedTexts([message]);
    const topK = Number(process.env.TOP_K || 5);
    const hits = await search(queryVec, topK);
    const prompt = buildPrompt(message, hits);
    const answer = await answerWithGemini(prompt);

    // naive token streaming
    const tokens = answer.split(/(\s+)/);
    for (const t of tokens) {
      res.write(`data: ${JSON.stringify({ type: "chunk", content: t })}\n\n`);
      await new Promise(r => setTimeout(r, 15));
    }
    res.write(`data: ${JSON.stringify({ type: "done", sources: hits.map((h, i)=>({ idx:i+1, url:h.payload.url, title:h.payload.article_title, score:h.score })) })}\n\n`);
    await pushMessage(sessionId, "user", message);
    await pushMessage(sessionId, "assistant", answer);
    res.end();
  } catch (e) {
    console.error(e);
    // best-effort error to stream
  }
});

app.get("/session/:id", async (req, res) => {
  const hist = await getHistory(req.params.id);
  res.json({ sessionId: req.params.id, messages: hist });
});

app.delete("/session/:id", async (req, res) => {
  await clearSession(req.params.id);
  res.json({ ok: true });
});

app.get("/health", (req,res)=> res.json({ ok: true }));

const port = Number(process.env.PORT || 3001);
app.listen(port, () => console.log(`API on http://localhost:${port}`));
