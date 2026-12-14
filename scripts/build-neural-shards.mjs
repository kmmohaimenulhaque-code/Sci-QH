import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const taxonomy = JSON.parse(fs.readFileSync(path.join(root, "src/data/taxonomy.json"), "utf8"));
const outDir = path.join(root, "public/data");
fs.mkdirSync(outDir, { recursive: true });

function hashSeed(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRand(seedStr) {
  const h = hashSeed(seedStr);
  return (h % 10000) / 10000;
}

// Compute exact same Science & Topic anchor positions as src/lib/neural-graph.ts
const sciences = taxonomy.sciences;
const sciAnchors = new Map();
const topicAnchors = new Map();

sciences.forEach((sci, si) => {
  const phi = Math.acos(1 - (2 * (si + 0.5)) / sciences.length);
  const theta = Math.PI * (1 + Math.sqrt(5)) * si;
  const R = 290;
  const sx = R * Math.sin(phi) * Math.cos(theta);
  const sy = R * Math.cos(phi) * 0.88;
  const sz = R * Math.sin(phi) * Math.sin(theta);
  sciAnchors.set(sci.id, { x: sx, y: sy, z: sz });

  const topics = [];
  for (const sub of sci.subcategories) {
    for (const tp of sub.topics) topics.push(tp);
  }
  topics.forEach((tp, ti) => {
    const tAngle = (ti / Math.max(1, topics.length)) * Math.PI * 2 + si * 0.45;
    const tR = 78 + (ti % 3) * 26;
    topicAnchors.set(tp.id, {
      x: sx + Math.cos(tAngle) * tR,
      y: sy + Math.sin(tAngle * 1.15) * (tR * 0.52),
      z: sz + Math.sin(tAngle) * tR,
    });
  });
});

const searchIndex = [];
let totalNodes = 0;
let totalEdges = 0;

for (const sci of sciences) {
  const packPath = path.join(root, "public/packs", `${sci.id}.json`);
  if (!fs.existsSync(packPath)) continue;
  const pack = JSON.parse(fs.readFileSync(packPath, "utf8"));
  const entries = Array.isArray(pack.entries) ? pack.entries : [];
  const sciAnchor = sciAnchors.get(sci.id);

  const nodes = [];
  const edges = [];
  const seenIds = new Set();

  entries.forEach((e, idx) => {
    if (!e || !e.id) return;
    const nodeId = `entry:${e.id}`;
    if (seenIds.has(nodeId)) return;
    seenIds.add(nodeId);

    const topicId = Array.isArray(e.topicPath) ? e.topicPath[2] : undefined;
    const anchor = (topicId && topicAnchors.get(topicId)) || sciAnchor;
    const ang = seededRand(e.id) * Math.PI * 2 + idx * 0.17;
    const dist = 28 + (idx % 7) * 9 + seededRand(`d:${e.id}`) * 18;
    const ref = e.ref || e.citation || e.source || e.canonicalId || e.id;

    nodes.push({
      id: nodeId,
      rawId: e.id,
      kind: "entry",
      label: e.title || e.id,
      subLabel: ref,
      scienceId: sci.id,
      x: Number((anchor.x + Math.cos(ang) * dist).toFixed(2)),
      y: Number((anchor.y + (seededRand(`y:${e.id}`) - 0.5) * 44).toFixed(2)),
      z: Number((anchor.z + Math.sin(ang) * dist).toFixed(2)),
      radius: 4.0,
      href: `#/entry/${encodeURIComponent(e.id)}`,
      entryType: e.type === "hadith" ? "hadith" : "ayah",
      grade: e.grade,
      gradedBy: e.gradedBy,
    });

    const parentId = topicId && topicAnchors.has(topicId) ? `topic:${topicId}` : `sci:${sci.id}`;
    edges.push({
      id: `ext:${e.id}->${parentId}`,
      from: nodeId,
      to: parentId,
      kind: "taxonomy",
    });

    searchIndex.push({
      id: nodeId,
      scienceId: sci.id,
      title: e.title || e.id,
      ref,
    });
  });

  totalNodes += nodes.length;
  totalEdges += edges.length;

  const shardPayload = {
    scienceId: sci.id,
    nodes,
    edges,
    crossScienceStubs: [],
  };

  fs.writeFileSync(
    path.join(outDir, `neural-shard-${sci.id}.json`),
    JSON.stringify(shardPayload),
    "utf8",
  );
}

fs.writeFileSync(
  path.join(outDir, "neural-search-index.json"),
  JSON.stringify(searchIndex),
  "utf8",
);

console.log(`Generated ${sciences.length} shards: ${totalNodes} extended nodes, ${totalEdges} edges, search index ${searchIndex.length} items.`);
