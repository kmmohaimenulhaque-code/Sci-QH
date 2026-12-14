import type { Entry } from "./types";
import type { LangCode } from "./i18n";
import type { LocaleContent } from "./locale-content";
import { entryTitle, topicName } from "./locale-content";
import { scienceName } from "./i18n-taxonomy";
import { taxonomy } from "./taxonomy";
import { isWave1Gem } from "./gems";
import { PIONEERS, pioneerName, type PioneerLocaleMap } from "./pioneers";
import { hashSeed } from "./engage";
import { href } from "./router";
import type { UserNeuralState } from "./neural-user";

export type NeuralNodeKind = "science" | "topic" | "entry" | "pioneer" | "user";
export type NeuralEdgeKind = "taxonomy" | "pioneer" | "related" | "keepsake" | "user";

export const HARD_MAX_DRAWN_NODES = 300;
export const HARD_MAX_DRAWN_EDGES = 400;
export const HARD_MAX_DRAWN_LABELS = 40;

export const LOD_TIERS = {
  0: { maxLabels: 16, maxEdges: 160 },
  1: { maxLabels: 32, maxEdges: 350 },
  2: { maxLabels: 40, maxEdges: 400 },
} as const;

export const MAX_LOADED_SHARDS = 3;

export interface NeuralNode {
  id: string;
  rawId: string;
  kind: NeuralNodeKind;
  label: string;
  subLabel: string;
  scienceId: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  href?: string;
  isGem?: boolean;
  isKeepsake?: boolean;
  isPinned?: boolean;
  entryType?: "ayah" | "hadith";
  grade?: string;
  gradedBy?: string;
  note?: string;
  clusterCount?: number;
}

export interface NeuralEdge {
  id: string;
  from: string;
  to: string;
  kind: NeuralEdgeKind;
}

export interface NeuralGraph {
  nodes: NeuralNode[];
  edges: NeuralEdge[];
  nodeMap: Map<string, NeuralNode>;
  neighbors: Map<string, Set<string>>;
  census: {
    sciences: number;
    topics: number;
    entries: number;
    pioneers: number;
    user: number;
    totalBase: number;
  };
}

export interface NeuralCamera {
  yaw: number;
  pitch: number;
  zoom: number;
  panX: number;
  panY: number;
  mode: "2.5d" | "2d";
}

export interface ProjectedNode {
  node: NeuralNode;
  sx: number;
  sy: number;
  baseSx: number;
  baseSy: number;
  depth: number;
  scale: number;
  r: number;
  glowAlpha: number;
}

export interface TapRecord {
  nodeId: string;
  ts: number;
  x: number;
  y: number;
}

export const DOUBLE_TAP_WINDOW_MS = 320;
export const DOUBLE_TAP_MAX_DIST_PX = 24;

/**
 * Deterministic render-only sinusoidal breathing offset per node.
 * Never mutates layout coordinates; returns zero offset when disabled (e.g. prefers-reduced-motion).
 */
export function nodeOscillationOffset(
  nodeId: string,
  timeMs: number,
  enabled: boolean,
): { dx: number; dy: number; rScale: number; glowAlpha: number } {
  if (!enabled) return { dx: 0, dy: 0, rScale: 1, glowAlpha: 1 };
  const phase = (hashSeed(`osc:${nodeId}`) / 0xffffffff) * Math.PI * 2;
  return {
    dx: Math.sin(timeMs * 0.0012 + phase) * 2.2,
    dy: Math.cos(timeMs * 0.0010 + phase * 1.3) * 2.2,
    rScale: 1 + 0.08 * Math.sin(timeMs * 0.002 + phase),
    glowAlpha: 0.85 + 0.15 * Math.sin(timeMs * 0.002 + phase),
  };
}

/**
 * Cursor-centered wheel zoom (plain wheel or ctrl/meta pinch-wheel),
 * ignoring horizontal deltaX drift so the page/canvas never scrolls horizontally.
 */
export function applyWheelZoom(
  prev: NeuralCamera,
  deltaY: number,
  cursorX: number,
  cursorY: number,
  viewportW: number,
  viewportH: number,
): NeuralCamera {
  if (!Number.isFinite(deltaY) || deltaY === 0) return prev;
  const clampedDelta = Math.max(-160, Math.min(160, deltaY));
  const factor = Math.exp(-clampedDelta * 0.0022);
  const nextZoom = Math.min(3.2, Math.max(0.45, prev.zoom * factor));
  if (nextZoom === prev.zoom) return prev;
  const ratio = nextZoom / prev.zoom;
  const dx = cursorX - viewportW * 0.5 - prev.panX;
  const dy = cursorY - viewportH * 0.5 - prev.panY;
  return {
    ...prev,
    zoom: nextZoom,
    panX: prev.panX - dx * (ratio - 1),
    panY: prev.panY - dy * (ratio - 1),
  };
}

/**
 * Check whether two clean taps on the same node fall within the double-tap window & distance.
 */
export function isDoubleTapHit(prev: TapRecord | null, next: TapRecord): boolean {
  if (!prev) return false;
  if (prev.nodeId !== next.nodeId) return false;
  const dt = next.ts - prev.ts;
  if (dt < 0 || dt > DOUBLE_TAP_WINDOW_MS) return false;
  return Math.hypot(next.x - prev.x, next.y - prev.y) <= DOUBLE_TAP_MAX_DIST_PX;
}

export type NeuralFilter = "all" | "ayah" | "hadith" | "gems" | "pioneers" | "keepsake" | "pinned" | "user";

/** Build the complete deterministic 725-base-node + user-node knowledge graph. */
export function buildNeuralGraph(params: {
  entries: Entry[];
  lang: LangCode;
  locale: LocaleContent | null;
  pioneerLocale: PioneerLocaleMap | null;
  keepsakeIds: Set<string>;
  pinnedIds: Set<string>;
  userState: UserNeuralState;
}): NeuralGraph {
  const { entries, lang, locale, pioneerLocale, keepsakeIds, pinnedIds, userState } = params;
  const nodes: NeuralNode[] = [];
  const edges: NeuralEdge[] = [];
  const nodeMap = new Map<string, NeuralNode>();
  const neighbors = new Map<string, Set<string>>();

  const addNode = (n: NeuralNode) => {
    if (nodeMap.has(n.id)) return;
    nodeMap.set(n.id, n);
    nodes.push(n);
    neighbors.set(n.id, new Set());
  };

  const addEdge = (from: string, to: string, kind: NeuralEdgeKind, id?: string) => {
    if (from === to || !nodeMap.has(from) || !nodeMap.has(to)) return;
    const eid = id ?? `${kind}:${from}->${to}`;
    edges.push({ id: eid, from, to, kind });
    neighbors.get(from)?.add(to);
    neighbors.get(to)?.add(from);
  };

  // 1. 12 Science hubs on a golden-angle sphere (R = 240)
  const sciCount = taxonomy.sciences.length;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const sciCoords = new Map<string, { x: number; y: number; z: number }>();

  taxonomy.sciences.forEach((sci, i) => {
    const yNorm = 1 - (i / Math.max(1, sciCount - 1)) * 2;
    const rAtY = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
    const theta = goldenAngle * i + 0.4;
    const R = 240;
    const x = Math.cos(theta) * rAtY * R;
    const y = yNorm * R * 0.85;
    const z = Math.sin(theta) * rAtY * R;
    sciCoords.set(sci.id, { x, y, z });

    const sid = `sci:${sci.id}`;
    addNode({
      id: sid,
      rawId: sci.id,
      kind: "science",
      label: scienceName(lang, sci.id, sci.name),
      subLabel: `${sci.subcategories.length} sub`,
      scienceId: sci.id,
      x,
      y,
      z,
      radius: 11,
      href: href.science(sci.id),
      isPinned: pinnedIds.has(sid),
      clusterCount: entries.filter((e) => e.topicPath[0] === sci.id).length,
    });
  });

  // 2. 148 Topics branching radially around their Science hub
  const topicCoords = new Map<string, { x: number; y: number; z: number }>();
  let topicCount = 0;

  for (const sci of taxonomy.sciences) {
    const sc = sciCoords.get(sci.id) ?? { x: 0, y: 0, z: 0 };
    const sciTopics: { subId: string; id: string; name: string }[] = [];
    for (const sub of sci.subcategories) {
      for (const top of sub.topics) {
        sciTopics.push({ subId: sub.id, id: top.id, name: top.name });
      }
    }
    sciTopics.forEach((top, idx) => {
      topicCount++;
      const tid = `topic:${sci.id}:${top.subId}:${top.id}`;
      const h1 = (hashSeed(`t1:${tid}`) / 0xffffffff) * Math.PI * 2;
      const h2 = ((hashSeed(`t2:${tid}`) / 0xffffffff) - 0.5) * Math.PI * 0.7;
      const spread = 135 + (idx % 3) * 28;
      const x = sc.x * 1.45 + Math.cos(h1) * Math.cos(h2) * spread;
      const y = sc.y * 1.45 + Math.sin(h2) * spread;
      const z = sc.z * 1.45 + Math.sin(h1) * Math.cos(h2) * spread;
      topicCoords.set(tid, { x, y, z });

      addNode({
        id: tid,
        rawId: top.id,
        kind: "topic",
        label: topicName(locale, top.id, top.name),
        subLabel: scienceName(lang, sci.id, sci.name),
        scienceId: sci.id,
        x,
        y,
        z,
        radius: 6.5,
        href: href.topic(sci.id, top.subId, top.id),
        isPinned: pinnedIds.has(tid),
      });
      addEdge(`sci:${sci.id}`, tid, "taxonomy");
    });
  }

  // 3. 515 Curated Entries clustered around their parent Topic
  let entryCount = 0;
  for (const e of entries) {
    entryCount++;
    const [sciId, subId, topId] = e.topicPath;
    const tid = `topic:${sciId}:${subId}:${topId}`;
    const tc = topicCoords.get(tid) ?? sciCoords.get(sciId) ?? { x: 0, y: 0, z: 0 };
    const a1 = (hashSeed(`e1:${e.id}`) / 0xffffffff) * Math.PI * 2;
    const a2 = ((hashSeed(`e2:${e.id}`) / 0xffffffff) - 0.5) * Math.PI;
    const dist = 48 + (hashSeed(`e3:${e.id}`) % 52);
    const x = tc.x + Math.cos(a1) * Math.cos(a2) * dist;
    const y = tc.y + Math.sin(a2) * dist;
    const z = tc.z + Math.sin(a1) * Math.cos(a2) * dist;

    const eid = `entry:${e.id}`;
    const ref0 = e.hadith?.references[0];
    const isGem = isWave1Gem(e.id);
    const isKeepsake = keepsakeIds.has(e.id);

    addNode({
      id: eid,
      rawId: e.id,
      kind: "entry",
      label: entryTitle(locale, e),
      subLabel: e.type === "ayah" && e.ayah
        ? `${e.ayah.surahName} ${e.ayah.surah}:${e.ayah.ayahFrom}`
        : (ref0 ? `${ref0.book} ${ref0.number}` : e.id),
      scienceId: sciId,
      x,
      y,
      z,
      radius: isGem || isKeepsake ? 5.2 : 3.8,
      href: href.entry(e.id),
      isGem,
      isKeepsake,
      isPinned: pinnedIds.has(eid),
      entryType: e.type,
      grade: ref0?.grade,
      gradedBy: ref0?.gradedBy,
    });
    if (nodeMap.has(tid)) {
      addEdge(tid, eid, "taxonomy");
    } else {
      addEdge(`sci:${sciId}`, eid, "taxonomy");
    }
  }

  // Entry relatedIds edges
  for (const e of entries) {
    const eid = `entry:${e.id}`;
    for (const rid of e.relatedIds) {
      const targetId = `entry:${rid}`;
      if (nodeMap.has(targetId) && e.id < rid) {
        addEdge(eid, targetId, "related");
      }
    }
  }

  // 4. 50 Pioneers anchored at centroid of linkedEntryIds (or scienceIds)
  let pioneerCount = 0;
  for (const p of PIONEERS) {
    pioneerCount++;
    const pid = `pioneer:${p.id}`;
    const anchorCoords = p.linkedEntryIds
      .map((eid) => nodeMap.get(`entry:${eid}`))
      .filter((n): n is NeuralNode => Boolean(n));
    const fallbackCoords = p.scienceIds
      .map((sid) => nodeMap.get(`sci:${sid}`))
      .filter((n): n is NeuralNode => Boolean(n));
    const refs = anchorCoords.length > 0 ? anchorCoords : fallbackCoords;

    let cx = 0, cy = 0, cz = 0;
    if (refs.length > 0) {
      for (const r of refs) { cx += r.x; cy += r.y; cz += r.z; }
      cx /= refs.length;
      cy /= refs.length;
      cz /= refs.length;
    }
    const jitterAngle = (hashSeed(`p:${p.id}`) / 0xffffffff) * Math.PI * 2;
    const x = cx * 0.85 + Math.cos(jitterAngle) * 38;
    const y = cy * 0.85 + Math.sin(jitterAngle) * 28;
    const z = cz * 0.85 + Math.cos(jitterAngle * 1.7) * 38;

    addNode({
      id: pid,
      rawId: p.id,
      kind: "pioneer",
      label: pioneerName(p, pioneerLocale),
      subLabel: `${p.dates} · ${p.region}`,
      scienceId: p.scienceIds[0] ?? "astronomy",
      x,
      y,
      z,
      radius: 7.2,
      href: href.pioneers(p.id),
      isPinned: pinnedIds.has(pid),
    });

    if (p.linkedEntryIds.length > 0) {
      for (const eid of p.linkedEntryIds) {
        addEdge(pid, `entry:${eid}`, "pioneer");
      }
    } else {
      for (const sid of p.scienceIds) {
        addEdge(pid, `sci:${sid}`, "pioneer");
      }
    }
  }

  // 5. User Custom Nodes (local 15-iteration anchor solver; never moves frozen 725 base nodes)
  const placedUser: NeuralNode[] = [];
  for (const u of userState.nodes) {
    const targets = u.targetIds
      .map((tid) => nodeMap.get(tid) ?? nodeMap.get(`entry:${tid}`) ?? nodeMap.get(`pioneer:${tid}`))
      .filter((n): n is NeuralNode => Boolean(n));
    let ux = 0, uy = 0, uz = 0;
    if (targets.length > 0) {
      for (const t of targets) { ux += t.x; uy += t.y; uz += t.z; }
      ux /= targets.length;
      uy /= targets.length;
      uz /= targets.length;
    }
    const h = (hashSeed(`u:${u.id}`) / 0xffffffff) * Math.PI * 2;
    ux += Math.cos(h) * 42;
    uy += Math.sin(h) * 32;
    uz += Math.sin(h * 1.3) * 42;

    // 15-iteration local repulsion against placed user nodes + nearby base nodes
    for (let iter = 0; iter < 15; iter++) {
      for (const other of placedUser) {
        const dx = ux - other.x;
        const dy = uy - other.y;
        const dz = uz - other.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 0.01 && d2 < 2400) {
          const push = (48 - Math.sqrt(d2)) * 0.25;
          const inv = 1 / Math.sqrt(d2);
          ux += dx * inv * push;
          uy += dy * inv * push;
          uz += dz * inv * push;
        }
      }
    }

    const uNode: NeuralNode = {
      id: u.id,
      rawId: u.id,
      kind: "user",
      label: u.label,
      subLabel: u.note || "Custom node",
      scienceId: targets[0]?.scienceId ?? "custom",
      x: ux,
      y: uy,
      z: uz,
      radius: 7.5,
      note: u.note,
      isPinned: pinnedIds.has(u.id),
    };
    placedUser.push(uNode);
    addNode(uNode);

    for (const t of targets) {
      addEdge(u.id, t.id, "user");
    }
  }

  for (const ue of userState.edges) {
    const from = nodeMap.has(ue.from) ? ue.from : nodeMap.has(`entry:${ue.from}`) ? `entry:${ue.from}` : ue.from;
    const to = nodeMap.has(ue.to) ? ue.to : nodeMap.has(`entry:${ue.to}`) ? `entry:${ue.to}` : ue.to;
    addEdge(from, to, "user", ue.id);
  }

  return {
    nodes,
    edges,
    nodeMap,
    neighbors,
    census: {
      sciences: sciCount,
      topics: topicCount,
      entries: entryCount,
      pioneers: pioneerCount,
      user: placedUser.length,
      totalBase: sciCount + topicCount + entryCount + pioneerCount,
    },
  };
}

export function lodTierForZoom(zoom: number, focusActive: boolean): 0 | 1 | 2 {
  if (focusActive || zoom >= 1.55) return 2;
  if (zoom >= 0.85) return 1;
  return 0;
}

export function matchesFilter(
  n: NeuralNode,
  filter: NeuralFilter,
  scienceFilter: string,
  query: string,
): boolean {
  if (scienceFilter !== "all" && n.kind !== "user" && n.scienceId !== scienceFilter) return false;
  if (filter === "ayah" && !(n.kind === "entry" && n.entryType === "ayah")) return false;
  if (filter === "hadith" && !(n.kind === "entry" && n.entryType === "hadith")) return false;
  if (filter === "gems" && !n.isGem) return false;
  if (filter === "pioneers" && n.kind !== "pioneer") return false;
  if (filter === "keepsake" && !n.isKeepsake) return false;
  if (filter === "pinned" && !n.isPinned) return false;
  if (filter === "user" && n.kind !== "user") return false;
  const q = query.trim().toLowerCase();
  if (q) {
    const hay = `${n.label} ${n.subLabel} ${n.rawId} ${n.note ?? ""}`.toLowerCase();
    return hay.includes(q);
  }
  return true;
}

/**
 * Project nodes into 2D screen coordinates and enforce LOD + hard per-frame
 * draw caps (<= 300 nodes, <= 400 edges, <= 40 labels) for 30k readiness.
 */
export function projectAndCullFrame(
  graph: NeuralGraph,
  camera: NeuralCamera,
  viewport: { width: number; height: number },
  opts: {
    filter: NeuralFilter;
    scienceFilter: string;
    query: string;
    selectedId: string | null;
    focusMode: boolean;
    timeMs?: number;
    oscillationEnabled?: boolean;
  },
): {
  projected: ProjectedNode[];
  projectedMap: Map<string, ProjectedNode>;
  edges: NeuralEdge[];
  labels: ProjectedNode[];
  tier: 0 | 1 | 2;
} {
  const { width, height } = viewport;
  const tier = lodTierForZoom(camera.zoom, opts.focusMode && Boolean(opts.selectedId));
  const tierCfg = LOD_TIERS[tier];
  const cosY = camera.mode === "2d" ? 1 : Math.cos(camera.yaw);
  const sinY = camera.mode === "2d" ? 0 : Math.sin(camera.yaw);
  const cosP = camera.mode === "2d" ? 1 : Math.cos(camera.pitch);
  const sinP = camera.mode === "2d" ? 0 : Math.sin(camera.pitch);
  const focal = 920;
  const cx = width * 0.5 + camera.panX;
  const cy = height * 0.5 + camera.panY;

  const hasFilter = opts.filter !== "all" || opts.scienceFilter !== "all" || opts.query.trim().length > 0;
  const focusNeighbors = opts.selectedId ? graph.neighbors.get(opts.selectedId) : undefined;

  const candidates: ProjectedNode[] = [];
  for (const n of graph.nodes) {
    // At Tier 0 without active filter/search, aggregate leaves into Science/Topic/Pioneer/User hubs
    if (tier === 0 && !hasFilter && n.kind === "entry" && !n.isKeepsake && !n.isPinned && n.id !== opts.selectedId) {
      continue;
    }
    if (hasFilter && !matchesFilter(n, opts.filter, opts.scienceFilter, opts.query)) {
      if (n.id !== opts.selectedId && !focusNeighbors?.has(n.id)) continue;
    }

    // Rotate 3D -> camera
    const x1 = n.x * cosY - n.z * sinY;
    const z1 = n.x * sinY + n.z * cosY;
    const y2 = n.y * cosP - z1 * sinP;
    const z2 = n.y * sinP + z1 * cosP;

    const persp = camera.mode === "2d" ? camera.zoom * 0.72 : (focal / Math.max(180, focal - z2)) * camera.zoom * 0.72;
    const baseSx = cx + x1 * persp;
    const baseSy = cy + y2 * persp;

    if (baseSx < -60 || baseSx > width + 60 || baseSy < -60 || baseSy > height + 60) continue;

    const osc = nodeOscillationOffset(n.id, opts.timeMs ?? 0, Boolean(opts.oscillationEnabled));
    const baseR = Math.max(2.4, n.radius * Math.min(1.6, Math.max(0.7, persp)));
    candidates.push({
      node: n,
      sx: baseSx + osc.dx,
      sy: baseSy + osc.dy,
      baseSx,
      baseSy,
      depth: z2,
      scale: persp,
      r: baseR * osc.rScale,
      glowAlpha: osc.glowAlpha,
    });
  }

  // Sort by priority (selected, 1-hop neighbor, science/pioneer/user, depth) and cap at HARD_MAX_DRAWN_NODES (300)
  const priorityScore = (p: ProjectedNode): number => {
    if (p.node.id === opts.selectedId) return 1000;
    if (focusNeighbors?.has(p.node.id)) return 800;
    if (p.node.kind === "user" || p.node.isPinned) return 600;
    if (p.node.kind === "science") return 500;
    if (p.node.kind === "pioneer") return 400;
    if (p.node.kind === "topic") return 300;
    return 100 + p.depth * 0.01;
  };

  candidates.sort((a, b) => priorityScore(b) - priorityScore(a));
  const projected = candidates.slice(0, HARD_MAX_DRAWN_NODES);
  // Paint back-to-front by depth
  projected.sort((a, b) => a.depth - b.depth);

  const projectedMap = new Map(projected.map((p) => [p.node.id, p]));

  // Edge culling strictly capped at min(tierCfg.maxEdges, HARD_MAX_DRAWN_EDGES)
  const edgeLimit = Math.min(tierCfg.maxEdges, HARD_MAX_DRAWN_EDGES);
  const edges: NeuralEdge[] = [];
  for (const e of graph.edges) {
    if (edges.length >= edgeLimit) break;
    if (!projectedMap.has(e.from) || !projectedMap.has(e.to)) continue;
    const touchesSelected = opts.selectedId && (e.from === opts.selectedId || e.to === opts.selectedId);
    if (e.kind === "pioneer" && tier < 1 && !touchesSelected && opts.filter !== "pioneers") continue;
    if (e.kind === "related" && tier < 2 && !touchesSelected && opts.filter !== "gems") continue;
    edges.push(e);
  }

  // Screen-space label collision grid capped at min(tierCfg.maxLabels, HARD_MAX_DRAWN_LABELS)
  const labelLimit = Math.min(tierCfg.maxLabels, HARD_MAX_DRAWN_LABELS);
  const cellW = width < 480 ? 76 : 84;
  const cellH = width < 480 ? 28 : 30;
  const occupied = new Set<string>();
  const labels: ProjectedNode[] = [];

  const labelOrder = [...projected].sort((a, b) => priorityScore(b) - priorityScore(a));
  for (const p of labelOrder) {
    if (labels.length >= labelLimit) break;
    if (tier === 0 && p.node.kind === "topic" && !hasFilter && p.node.id !== opts.selectedId) continue;
    const gx = Math.floor(p.sx / cellW);
    const gy = Math.floor(p.sy / cellH);
    const key = `${gx}:${gy}`;
    if (occupied.has(key) && p.node.id !== opts.selectedId) continue;
    occupied.add(key);
    labels.push(p);
  }

  return { projected, projectedMap, edges, labels, tier };
}

export function hitTestProjected(
  projected: ProjectedNode[],
  px: number,
  py: number,
  hitRadius = 30,
): ProjectedNode | null {
  const r2 = hitRadius * hitRadius;
  let best: ProjectedNode | null = null;
  let bestD2 = r2;
  // Iterate front-to-back
  for (let i = projected.length - 1; i >= 0; i--) {
    const p = projected[i];
    const dx = p.sx - px;
    const dy = p.sy - py;
    const d2 = dx * dx + dy * dy;
    if (d2 <= bestD2) {
      bestD2 = d2;
      best = p;
    }
  }
  return best;
}

// --- 30K Extended Corpus Lazy Shard & Search Index Manager ---

export interface ExtendedSearchItem {
  id: string;
  scienceId: string;
  title: string;
  ref: string;
}

export interface ExtendedShardPayload {
  scienceId: string;
  nodes: NeuralNode[];
  edges: NeuralEdge[];
  crossScienceStubs: { from: string; toScienceId: string }[];
}

export class ExtendedCorpusManager {
  private searchIndex: ExtendedSearchItem[] | null = null;
  private indexFailed = false;
  private loadedShards = new Map<string, ExtendedShardPayload>();
  private lruOrder: string[] = [];

  constructor(private fetcher: (url: string, init?: RequestInit) => Promise<Response> = (u, init) => fetch(u, init)) {}

  async loadSearchIndex(): Promise<{ items: ExtendedSearchItem[]; degraded: boolean }> {
    if (this.searchIndex) return { items: this.searchIndex, degraded: false };
    if (this.indexFailed) return { items: [], degraded: true };
    try {
      const res = await this.fetcher("/data/neural-search-index.json");
      if (!res.ok) {
        this.indexFailed = true;
        return { items: [], degraded: true };
      }
      const data = (await res.json()) as ExtendedSearchItem[];
      this.searchIndex = Array.isArray(data) ? data : [];
      return { items: this.searchIndex, degraded: false };
    } catch {
      this.indexFailed = true;
      return { items: [], degraded: true };
    }
  }

  async loadShard(scienceId: string): Promise<ExtendedShardPayload | null> {
    const existing = this.loadedShards.get(scienceId);
    if (existing) {
      this.lruOrder = [...this.lruOrder.filter((s) => s !== scienceId), scienceId];
      return existing;
    }
    try {
      const res = await this.fetcher(`/data/neural-shard-${scienceId}.json`);
      if (!res.ok) return null;
      const payload = (await res.json()) as ExtendedShardPayload;
      this.loadedShards.set(scienceId, payload);
      this.lruOrder.push(scienceId);
      while (this.lruOrder.length > MAX_LOADED_SHARDS) {
        const oldest = this.lruOrder.shift();
        if (oldest) this.loadedShards.delete(oldest);
      }
      return payload;
    } catch {
      return null;
    }
  }

  loadedShardIds(): string[] {
    return [...this.lruOrder];
  }

  /**
   * Progressively fetch extended per-science shards without blocking first paint.
   * Respects AbortSignal and preserves already-loaded shards if some fail.
   */
  async loadShardsProgressively(
    scienceIds: string[],
    opts: {
      signal?: AbortSignal;
      onProgress?: (p: ShardLoadProgress) => void;
    } = {},
  ): Promise<{ shards: ExtendedShardPayload[]; failed: string[]; cancelled: boolean }> {
    const shards: ExtendedShardPayload[] = [];
    const failed: string[] = [];
    let nodesLoaded = 0;
    const total = scienceIds.length;

    for (let i = 0; i < scienceIds.length; i++) {
      if (opts.signal?.aborted) {
        return { shards, failed, cancelled: true };
      }
      const scienceId = scienceIds[i];
      try {
        const res = await this.fetcher(`/data/neural-shard-${scienceId}.json`, { signal: opts.signal });
        if (opts.signal?.aborted) {
          return { shards, failed, cancelled: true };
        }
        if (!res.ok) {
          failed.push(scienceId);
        } else {
          const payload = (await res.json()) as ExtendedShardPayload;
          if (payload && Array.isArray(payload.nodes)) {
            shards.push(payload);
            nodesLoaded += payload.nodes.length;
          } else {
            failed.push(scienceId);
          }
        }
      } catch {
        if (opts.signal?.aborted) {
          return { shards, failed, cancelled: true };
        }
        failed.push(scienceId);
      }

      opts.onProgress?.({
        loaded: shards.length,
        attempted: i + 1,
        total,
        nodesLoaded,
        failed: [...failed],
        done: i === scienceIds.length - 1,
      });
    }

    return { shards, failed, cancelled: false };
  }
}

export interface ShardLoadProgress {
  loaded: number;
  attempted: number;
  total: number;
  nodesLoaded: number;
  failed: string[];
  done: boolean;
}

/**
 * Merge loaded extended-corpus shards onto the 725-node core graph without
 * mutating base coordinates; per-frame LOD/hard caps still apply in projectAndCullFrame.
 */
export function mergeExtendedShardsIntoGraph(
  base: NeuralGraph,
  shards: ExtendedShardPayload[],
): NeuralGraph {
  if (shards.length === 0) return base;
  const nodes = [...base.nodes];
  const edges = [...base.edges];
  const nodeMap = new Map(base.nodeMap);
  const neighbors = new Map<string, Set<string>>();
  for (const [k, v] of base.neighbors.entries()) {
    neighbors.set(k, new Set(v));
  }
  const edgeKeys = new Set(base.edges.map((e) => `${e.from}|${e.to}|${e.kind}`));
  let addedEntries = 0;

  for (const shard of shards) {
    for (const n of shard.nodes) {
      if (nodeMap.has(n.id)) continue;
      nodes.push(n);
      nodeMap.set(n.id, n);
      neighbors.set(n.id, new Set());
      addedEntries++;
    }
    for (const e of shard.edges ?? []) {
      if (!nodeMap.has(e.from) || !nodeMap.has(e.to)) continue;
      const key = `${e.from}|${e.to}|${e.kind}`;
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);
      edges.push(e);
      neighbors.get(e.from)?.add(e.to);
      neighbors.get(e.to)?.add(e.from);
    }
    for (const stub of shard.crossScienceStubs ?? []) {
      const target = `sci:${stub.toScienceId}`;
      if (!nodeMap.has(stub.from) || !nodeMap.has(target)) continue;
      const key = `${stub.from}|${target}|related`;
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);
      edges.push({ id: `stub:${stub.from}->${target}`, from: stub.from, to: target, kind: "related" });
      neighbors.get(stub.from)?.add(target);
      neighbors.get(target)?.add(stub.from);
    }
  }

  return {
    nodes,
    edges,
    nodeMap,
    neighbors,
    census: {
      ...base.census,
      entries: base.census.entries + addedEntries,
    },
  };
}
