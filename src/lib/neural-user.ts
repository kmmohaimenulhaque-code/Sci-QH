import QRCode from "qrcode";
import { kvGet, kvPut } from "./store";

export const NEURAL_USER_STORAGE_KEY = "sci-qh-neural-user";
export const NEURAL_PINS_STORAGE_KEY = "sci-qh-neural-pins";
export const NEURAL_PREFS_STORAGE_KEY = "sci-qh-neural-prefs";
export const NEURAL_LAYOUT_VERSION = 1;

export interface NeuralMapPrefs {
  motionEnabled: boolean;
  backdropEnabled: boolean;
  fullCorpusOn: boolean;
  filter: string;
  scienceFilter: string;
  focusMode: boolean;
  camera: {
    yaw: number;
    pitch: number;
    zoom: number;
    panX: number;
    panY: number;
    mode: "2.5d" | "2d";
  };
}

export const MAX_USER_NODES = 100;
export const MAX_USER_EDGES = 250;
export const MAX_QSIENCE_BYTES = 256 * 1024;
export const MAX_PINS = 200;

export const QR_MAX_NODES = 10;
export const QR_MAX_EDGES = 20;
export const QR_MAX_BYTES = 1400;

export interface UserNeuralNode {
  id: string;
  label: string;
  note: string;
  targetIds: string[];
  createdAt: number;
}

export interface UserNeuralEdge {
  id: string;
  from: string;
  to: string;
}

export interface UserNeuralState {
  nodes: UserNeuralNode[];
  edges: UserNeuralEdge[];
}

export interface NeuralSharePackage {
  version: 1;
  kind: "sci-qh-neural-pack";
  layoutVersion: number;
  title: string;
  nodes: UserNeuralNode[];
  edges: UserNeuralEdge[];
  pinnedIds?: string[];
}

export interface NeuralImportPreview {
  ok: boolean;
  error?: string;
  title: string;
  nodes: UserNeuralNode[];
  edges: UserNeuralEdge[];
  pinnedIds: string[];
  droppedInvalidEdges: number;
  conflicts: number;
}

export type ImportMode = "merge" | "replace";
export type ConflictPolicy = "keep-both" | "skip" | "overwrite";

/** Strip HTML tags, control chars, and bidi override chars; normalise whitespace. */
export function sanitizePlainText(raw: string, maxLen: number): string {
  return String(raw ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function validateNodeTitle(raw: string): {
  ok: boolean;
  value: string;
  errorKey?: "neuralMapNameErrorEmpty" | "neuralMapNameErrorTooLong";
} {
  const cleaned = String(raw ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length === 0) return { ok: false, value: "", errorKey: "neuralMapNameErrorEmpty" };
  if (cleaned.length > 80) return { ok: false, value: cleaned.slice(0, 80), errorKey: "neuralMapNameErrorTooLong" };
  return { ok: true, value: cleaned };
}

export function makeUserNodeId(label: string, existingIds: Set<string>): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24) || "node";
  let h = 2166136261;
  const seed = `${label}:${Date.now()}:${existingIds.size}`;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let candidate = `user:${slug}-${(h >>> 0).toString(36).slice(0, 5)}`;
  let suffix = 2;
  while (existingIds.has(candidate)) {
    candidate = `user:${slug}-${(h >>> 0).toString(36).slice(0, 4)}-${suffix++}`;
  }
  return candidate;
}

export function loadUserNeuralState(): { state: UserNeuralState; resetNotice: boolean } {
  try {
    const raw = localStorage.getItem(NEURAL_USER_STORAGE_KEY);
    if (!raw) return { state: { nodes: [], edges: [] }, resetNotice: false };
    const parsed = JSON.parse(raw) as Partial<UserNeuralState>;
    if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
      localStorage.removeItem(NEURAL_USER_STORAGE_KEY);
      return { state: { nodes: [], edges: [] }, resetNotice: true };
    }
    const nodes = parsed.nodes
      .filter((n): n is UserNeuralNode => Boolean(n && typeof n.id === "string" && typeof n.label === "string"))
      .slice(0, MAX_USER_NODES)
      .map((n) => ({
        id: n.id.startsWith("user:") ? n.id : `user:${n.id}`,
        label: sanitizePlainText(n.label, 80) || "Untitled",
        note: sanitizePlainText(n.note ?? "", 240),
        targetIds: Array.isArray(n.targetIds) ? n.targetIds.filter((t) => typeof t === "string") : [],
        createdAt: typeof n.createdAt === "number" ? n.createdAt : Date.now(),
      }));
    const edges = parsed.edges
      .filter((e): e is UserNeuralEdge => Boolean(e && typeof e.from === "string" && typeof e.to === "string"))
      .slice(0, MAX_USER_EDGES)
      .map((e, idx) => ({
        id: typeof e.id === "string" ? e.id : `ue:${idx}:${e.from}->${e.to}`,
        from: e.from,
        to: e.to,
      }));
    return { state: { nodes, edges }, resetNotice: false };
  } catch {
    try { localStorage.removeItem(NEURAL_USER_STORAGE_KEY); } catch { /* ignore */ }
    return { state: { nodes: [], edges: [] }, resetNotice: true };
  }
}

export function migrateLegacyNeuralStorage(): void {
  try {
    if (!localStorage.getItem(NEURAL_USER_STORAGE_KEY)) {
      const legacyUser = localStorage.getItem("sci-qh-neural-user-v0");
      if (legacyUser) localStorage.setItem(NEURAL_USER_STORAGE_KEY, legacyUser);
    }
    if (!localStorage.getItem(NEURAL_PINS_STORAGE_KEY)) {
      const legacyPins = localStorage.getItem("sci-qh-neural-pins-v0");
      if (legacyPins) localStorage.setItem(NEURAL_PINS_STORAGE_KEY, legacyPins);
    }
    if (!localStorage.getItem(NEURAL_PREFS_STORAGE_KEY) && typeof sessionStorage !== "undefined") {
      const legacyCam = sessionStorage.getItem("sci-qh-map-cam");
      if (legacyCam) {
        const cam = JSON.parse(legacyCam);
        if (cam && typeof cam.zoom === "number") {
          localStorage.setItem(NEURAL_PREFS_STORAGE_KEY, JSON.stringify({ camera: cam }));
        }
      }
    }
  } catch {
    /* never wipe on migration error */
  }
}

export function saveUserNeuralState(state: UserNeuralState): boolean {
  const payload = {
    nodes: state.nodes.slice(0, MAX_USER_NODES),
    edges: state.edges.slice(0, MAX_USER_EDGES),
  };
  kvPut("neural-user-state", payload).catch(() => undefined);
  try {
    localStorage.setItem(NEURAL_USER_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export async function hydrateUserNeuralStateFromIdb(): Promise<UserNeuralState | null> {
  try {
    if (localStorage.getItem(NEURAL_USER_STORAGE_KEY)) return null;
    const saved = await kvGet<UserNeuralState>("neural-user-state");
    if (saved && Array.isArray(saved.nodes) && Array.isArray(saved.edges)) {
      try { localStorage.setItem(NEURAL_USER_STORAGE_KEY, JSON.stringify(saved)); } catch { /* ignore */ }
      return saved;
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function loadPinnedIds(): string[] {
  try {
    const raw = localStorage.getItem(NEURAL_PINS_STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) {
      localStorage.removeItem(NEURAL_PINS_STORAGE_KEY);
      return [];
    }
    return arr.filter((x): x is string => typeof x === "string").slice(0, MAX_PINS);
  } catch {
    try { localStorage.removeItem(NEURAL_PINS_STORAGE_KEY); } catch { /* ignore */ }
    return [];
  }
}

export function savePinnedIds(pins: string[]): boolean {
  const deduped = [...new Set(pins)].slice(0, MAX_PINS);
  kvPut("neural-pins", deduped).catch(() => undefined);
  try {
    localStorage.setItem(NEURAL_PINS_STORAGE_KEY, JSON.stringify(deduped));
    return true;
  } catch {
    return false;
  }
}

export function defaultNeuralMapPrefs(reducedMotion: boolean): NeuralMapPrefs {
  return {
    motionEnabled: !reducedMotion,
    backdropEnabled: true,
    fullCorpusOn: false,
    filter: "all",
    scienceFilter: "all",
    focusMode: false,
    camera: {
      yaw: 0.35,
      pitch: -0.18,
      zoom: 0.9,
      panX: 0,
      panY: 0,
      mode: reducedMotion ? "2d" : "2.5d",
    },
  };
}

export function loadNeuralMapPrefs(reducedMotion: boolean): { prefs: NeuralMapPrefs; resetNotice: boolean } {
  const def = defaultNeuralMapPrefs(reducedMotion);
  try {
    const raw = localStorage.getItem(NEURAL_PREFS_STORAGE_KEY);
    if (!raw) return { prefs: def, resetNotice: false };
    const p = JSON.parse(raw) as Partial<NeuralMapPrefs>;
    if (!p || typeof p !== "object") {
      localStorage.removeItem(NEURAL_PREFS_STORAGE_KEY);
      return { prefs: def, resetNotice: true };
    }
    const cam = p.camera && typeof p.camera === "object" ? p.camera : def.camera;
    return {
      prefs: {
        motionEnabled: reducedMotion ? false : (typeof p.motionEnabled === "boolean" ? p.motionEnabled : def.motionEnabled),
        backdropEnabled: typeof p.backdropEnabled === "boolean" ? p.backdropEnabled : def.backdropEnabled,
        fullCorpusOn: typeof p.fullCorpusOn === "boolean" ? p.fullCorpusOn : def.fullCorpusOn,
        filter: typeof p.filter === "string" ? p.filter : def.filter,
        scienceFilter: typeof p.scienceFilter === "string" ? p.scienceFilter : def.scienceFilter,
        focusMode: typeof p.focusMode === "boolean" ? p.focusMode : def.focusMode,
        camera: {
          yaw: typeof cam.yaw === "number" ? cam.yaw : def.camera.yaw,
          pitch: typeof cam.pitch === "number" ? cam.pitch : def.camera.pitch,
          zoom: typeof cam.zoom === "number" ? Math.min(3.2, Math.max(0.45, cam.zoom)) : def.camera.zoom,
          panX: typeof cam.panX === "number" ? cam.panX : def.camera.panX,
          panY: typeof cam.panY === "number" ? cam.panY : def.camera.panY,
          mode: reducedMotion ? "2d" : cam.mode === "2d" ? "2d" : "2.5d",
        },
      },
      resetNotice: false,
    };
  } catch {
    try { localStorage.removeItem(NEURAL_PREFS_STORAGE_KEY); } catch { /* ignore */ }
    return { prefs: def, resetNotice: true };
  }
}

export function saveNeuralMapPrefs(prefs: NeuralMapPrefs): boolean {
  try {
    localStorage.setItem(NEURAL_PREFS_STORAGE_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}

/**
 * Build share package strictly from user nodes/edges + optional explicit opt-in
 * pinnedIds. NEVER reads sci-qh-keepsake or sci-qh-notes.
 */
export function buildNeuralSharePackage(
  state: UserNeuralState,
  pinnedIds: string[],
  opts: { title?: string; includeBookmarks?: boolean } = {},
): NeuralSharePackage {
  const includeBookmarks = opts.includeBookmarks === true;
  const pkg: NeuralSharePackage = {
    version: 1,
    kind: "sci-qh-neural-pack",
    layoutVersion: NEURAL_LAYOUT_VERSION,
    title: sanitizePlainText(opts.title ?? "Neural Map Pack", 80) || "Neural Map Pack",
    nodes: state.nodes.slice(0, MAX_USER_NODES),
    edges: state.edges.slice(0, MAX_USER_EDGES),
  };
  if (includeBookmarks) {
    pkg.pinnedIds = pinnedIds.slice(0, MAX_PINS);
  }
  return pkg;
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(b64: string): string {
  const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
  const norm = b64.replace(/-/g, "+").replace(/_/g, "/") + pad;
  const bin = atob(norm);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function encodeNeuralQrPayload(
  pkg: NeuralSharePackage,
  origin = "https://sciqh.vercel.app",
): { ok: true; url: string; bytes: number } | { ok: false; overCap: true; bytes: number } {
  const json = JSON.stringify(pkg);
  const token = toBase64Url(json);
  const url = `${origin}/#/map?pack=${token}`;
  const bytes = new TextEncoder().encode(url).length;
  if (
    pkg.nodes.length > QR_MAX_NODES ||
    pkg.edges.length > QR_MAX_EDGES ||
    bytes > QR_MAX_BYTES
  ) {
    return { ok: false, overCap: true, bytes };
  }
  return { ok: true, url, bytes };
}

export async function generateNeuralQrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#f4ece0", light: "#121216" },
  });
}

export function parseNeuralPack(
  rawText: string,
  validCorpusIds: Set<string>,
  existingNodeIds: Set<string> = new Set(),
): NeuralImportPreview {
  const byteLen = new TextEncoder().encode(rawText).length;
  if (byteLen > MAX_QSIENCE_BYTES) {
    return { ok: false, error: "File exceeds 256 KB limit.", title: "", nodes: [], edges: [], pinnedIds: [], droppedInvalidEdges: 0, conflicts: 0 };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: "Invalid JSON format.", title: "", nodes: [], edges: [], pinnedIds: [], droppedInvalidEdges: 0, conflicts: 0 };
  }
  if (!parsed || typeof parsed !== "object") {
    return { ok: false, error: "Invalid package structure.", title: "", nodes: [], edges: [], pinnedIds: [], droppedInvalidEdges: 0, conflicts: 0 };
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.kind !== "sci-qh-neural-pack" || obj.version !== 1 || !Array.isArray(obj.nodes)) {
    return { ok: false, error: "Unsupported .qscience neural pack.", title: "", nodes: [], edges: [], pinnedIds: [], droppedInvalidEdges: 0, conflicts: 0 };
  }
  if (obj.nodes.length > MAX_USER_NODES) {
    return { ok: false, error: `Package exceeds ${MAX_USER_NODES} nodes limit.`, title: "", nodes: [], edges: [], pinnedIds: [], droppedInvalidEdges: 0, conflicts: 0 };
  }
  const rawEdges = Array.isArray(obj.edges) ? obj.edges : [];
  if (rawEdges.length > MAX_USER_EDGES) {
    return { ok: false, error: `Package exceeds ${MAX_USER_EDGES} edges limit.`, title: "", nodes: [], edges: [], pinnedIds: [], droppedInvalidEdges: 0, conflicts: 0 };
  }

  const incomingIds = new Set<string>();
  const nodes: UserNeuralNode[] = [];
  let conflicts = 0;

  for (const item of obj.nodes) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const rawId = sanitizePlainText(String(rec.id ?? ""), 64);
    const id = rawId.startsWith("user:") ? rawId : `user:${rawId || `node-${nodes.length + 1}`}`;
    const label = sanitizePlainText(String(rec.label ?? ""), 80);
    if (!label) continue;
    if (existingNodeIds.has(id)) conflicts++;
    incomingIds.add(id);
    const targetIds = Array.isArray(rec.targetIds)
      ? rec.targetIds.filter((t): t is string => typeof t === "string" && (validCorpusIds.has(t) || t.startsWith("user:")))
      : [];
    nodes.push({
      id,
      label,
      note: sanitizePlainText(String(rec.note ?? ""), 240),
      targetIds,
      createdAt: typeof rec.createdAt === "number" ? rec.createdAt : Date.now(),
    });
  }

  const knownAll = new Set([...validCorpusIds, ...existingNodeIds, ...incomingIds]);
  const edges: UserNeuralEdge[] = [];
  let droppedInvalidEdges = 0;
  for (let i = 0; i < rawEdges.length; i++) {
    const e = rawEdges[i] as Record<string, unknown>;
    if (!e || typeof e.from !== "string" || typeof e.to !== "string") {
      droppedInvalidEdges++;
      continue;
    }
    if (!knownAll.has(e.from) || !knownAll.has(e.to)) {
      droppedInvalidEdges++;
      continue;
    }
    edges.push({
      id: typeof e.id === "string" ? sanitizePlainText(e.id, 80) : `ue:imp:${i}:${e.from}->${e.to}`,
      from: e.from,
      to: e.to,
    });
  }

  const pinnedIds = Array.isArray(obj.pinnedIds)
    ? obj.pinnedIds.filter((p): p is string => typeof p === "string" && knownAll.has(p)).slice(0, MAX_PINS)
    : [];

  return {
    ok: true,
    title: sanitizePlainText(String(obj.title ?? "Imported Pack"), 80) || "Imported Pack",
    nodes,
    edges,
    pinnedIds,
    droppedInvalidEdges,
    conflicts,
  };
}

export function decodeNeuralQrToken(
  token: string,
  validCorpusIds: Set<string>,
  existingNodeIds: Set<string> = new Set(),
): NeuralImportPreview {
  try {
    return parseNeuralPack(fromBase64Url(token), validCorpusIds, existingNodeIds);
  } catch {
    return { ok: false, error: "Invalid QR token.", title: "", nodes: [], edges: [], pinnedIds: [], droppedInvalidEdges: 0, conflicts: 0 };
  }
}

export function applyNeuralImport(
  current: UserNeuralState,
  currentPins: string[],
  preview: NeuralImportPreview,
  mode: ImportMode,
  conflictPolicy: ConflictPolicy,
): {
  nextState: UserNeuralState;
  nextPins: string[];
  undoState: UserNeuralState;
  undoPins: string[];
} {
  const undoState: UserNeuralState = {
    nodes: current.nodes.map((n) => ({ ...n, targetIds: [...n.targetIds] })),
    edges: current.edges.map((e) => ({ ...e })),
  };
  const undoPins = [...currentPins];

  if (mode === "replace") {
    return {
      nextState: {
        nodes: preview.nodes.slice(0, MAX_USER_NODES),
        edges: preview.edges.slice(0, MAX_USER_EDGES),
      },
      nextPins: preview.pinnedIds.slice(0, MAX_PINS),
      undoState,
      undoPins,
    };
  }

  const nodeMap = new Map(current.nodes.map((n) => [n.id, n]));
  const allIds = new Set(nodeMap.keys());
  const idRemap = new Map<string, string>();

  for (const inc of preview.nodes) {
    if (!nodeMap.has(inc.id)) {
      nodeMap.set(inc.id, inc);
      allIds.add(inc.id);
    } else if (conflictPolicy === "skip") {
      continue;
    } else if (conflictPolicy === "overwrite") {
      nodeMap.set(inc.id, inc);
    } else {
      // keep-both with suffix
      let n = 2;
      let newId = `${inc.id}-${n}`;
      while (allIds.has(newId)) {
        n++;
        newId = `${inc.id}-${n}`;
      }
      allIds.add(newId);
      idRemap.set(inc.id, newId);
      nodeMap.set(newId, { ...inc, id: newId, label: sanitizePlainText(`${inc.label} (${n})`, 80) });
    }
  }

  const edgeSet = new Map(current.edges.map((e) => [`${e.from}->${e.to}`, e]));
  for (const e of preview.edges) {
    const from = idRemap.get(e.from) ?? e.from;
    const to = idRemap.get(e.to) ?? e.to;
    const key = `${from}->${to}`;
    if (!edgeSet.has(key)) {
      edgeSet.set(key, { ...e, from, to });
    }
  }

  const nextPins = [...new Set([...currentPins, ...preview.pinnedIds])].slice(0, MAX_PINS);
  return {
    nextState: {
      nodes: [...nodeMap.values()].slice(0, MAX_USER_NODES),
      edges: [...edgeSet.values()].slice(0, MAX_USER_EDGES),
    },
    nextPins,
    undoState,
    undoPins,
  };
}
