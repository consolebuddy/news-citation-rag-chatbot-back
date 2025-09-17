import "dotenv/config.js";
import Parser from "rss-parser";
import fetch from "node-fetch";
import { JSDOM } from "jsdom";
import { embedTexts } from "./embed.js";
import { ensureCollection, upsertPoints } from "./vector.js";
import { randomUUID } from "node:crypto";

const rssList = (process.env.RSS_FEEDS || "").split(",").map(s => s.trim()).filter(Boolean);

function extractTextFromHtml(html) {
  const dom = new JSDOM(html);
  const doc = dom.window.document;
  // remove scripts/styles
  doc.querySelectorAll("script,style,noscript").forEach(n => n.remove());
  const text = doc.body ? doc.body.textContent : "";
  return text.replace(/\s+/g," ").trim();
}

function chunkText(text, maxLen=800) {
  const words = text.split(" ");
  const chunks = [];
  let cur = [];
  for (const w of words) {
    cur.push(w);
    if (cur.join(" ").length > maxLen) {
      chunks.push(cur.join(" "));
      cur = [];
    }
  }
  if (cur.length) chunks.push(cur.join(" "));
  return chunks;
}

async function scrapeUrl(url) {
  try {
    const r = await fetch(url, { redirect: "follow" });
    const html = await r.text();
    return extractTextFromHtml(html);
  } catch (e) {
    console.error("scrape failed", url, e.message);
    return "";
  }
}

async function run() {
  const parser = new Parser();
  let items = [];
  for (const feed of rssList) {
    console.log("Fetching feed", feed);
    const f = await parser.parseURL(feed);
    items = items.concat(f.items || []);
  }
  items = items.slice(0, 60); // cap ~50-60

  const docs = [];
  for (const it of items) {
    const url = it.link;
    const raw = await scrapeUrl(url);
    const text = raw || (it.contentSnippet || "");
    if (!text) continue;
    const chunks = chunkText(text, 900).slice(0, 8); // up to 8 chunks/article
    chunks.forEach((c, idx) => {
      docs.push({
        id: randomUUID(),
        article_title: it.title || "Untitled",
        url,
        chunk: c,
        chunk_index: idx
      });
    });
  }

  if (docs.length === 0) {
    console.log("No documents collected. Check RSS_FEEDS or network.");
    return;
  }

  const vectors = await embedTexts(docs.map(d => d.chunk));
  await ensureCollection(vectors[0].length);
  await upsertPoints(vectors, docs);
  console.log(`Ingested ${docs.length} chunks.`);
}

run().catch(e => {
  console.error(e);
  process.exit(1);
});
