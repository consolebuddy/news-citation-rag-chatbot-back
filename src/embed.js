import fetch from "node-fetch";

const JINA_URL = "https://api.jina.ai/v1/embeddings";
const JINA_API_KEY = process.env.JINA_API_KEY;

export async function embedTexts(texts, batchSize = 64) {
  if (!JINA_API_KEY) throw new Error("Missing JINA_API_KEY");

  const all = [];
  for (let i = 0; i < texts.length; i += batchSize) {
    const chunk = texts.slice(i, i + batchSize);
    const body = {
      // Jina uses OpenAI-style schema: only `model` and `input` are required.
      model: "jina-embeddings-v3",
      input: chunk
    };

    const resp = await fetch(JINA_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${JINA_API_KEY}`,
        "Accept": "application/json"
      },
      body: JSON.stringify(body)
    });

    if (!resp.ok) {
      const t = await resp.text();
      throw new Error("Jina error: " + t);
    }
    const data = await resp.json();
    const vecs = data.data.map(d => d.embedding);
    all.push(...vecs);
  }
  return all;
}
