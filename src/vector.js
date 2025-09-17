import { QdrantClient } from "@qdrant/qdrant-js";

const QDRANT_URL = process.env.QDRANT_URL || "http://localhost:6333";
const QDRANT_API_KEY = process.env.QDRANT_API_KEY || undefined;
export const COLLECTION_NAME = process.env.COLLECTION_NAME || "news_chunks";

export const qdrant = new QdrantClient({ url: QDRANT_URL, apiKey: QDRANT_API_KEY });

export async function ensureCollection(dim) {
  const exists = await qdrant.getCollections().then(r => r.collections.find(c => c.name === COLLECTION_NAME));
  if (!exists) {
    await qdrant.createCollection(COLLECTION_NAME, {
      vectors: { size: dim, distance: "Cosine" }
    });
  }
}

export async function upsertPoints(vectors, payloads) {
  // vectors: number[][], payloads: object[] with id
  const points = vectors.map((v, i) => ({
    id: payloads[i].id,
    vector: v,
    payload: payloads[i],
  }));
  await qdrant.upsert(COLLECTION_NAME, { points });
}

export async function search(queryVector, topK=5) {
  const res = await qdrant.search(COLLECTION_NAME, {
    vector: queryVector,
    limit: topK,
    with_payload: true,
  });
  return res;
}
