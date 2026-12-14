import { beforeEach, describe, expect, it } from "vitest";
import { bundledEntries } from "./taxonomy";
import type { Entry } from "./types";
import { LANGUAGES, t, type MsgKey } from "./i18n";
import { parseHash } from "./router";
import {
  ExtendedCorpusManager,
  HARD_MAX_DRAWN_EDGES,
  HARD_MAX_DRAWN_LABELS,
  HARD_MAX_DRAWN_NODES,
  LOD_TIERS,
  MAX_LOADED_SHARDS,
  buildNeuralGraph,
  projectAndCullFrame,
  type NeuralEdge,
  type NeuralGraph,
  type NeuralNode,
} from "./neural-graph";
import {
  MAX_USER_NODES,
  NEURAL_USER_STORAGE_KEY,
  QR_MAX_BYTES,
  QR_MAX_NODES,
  applyNeuralImport,
  buildNeuralSharePackage,
  encodeNeuralQrPayload,
  loadUserNeuralState,
  makeUserNodeId,
  parseNeuralPack,
  sanitizePlainText,
  validateNodeTitle,
} from "./neural-user";

const entries = bundledEntries as Entry[];

function ensureLocalStorageMock(): void {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => {
        store.clear();
      },
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      get length() {
        return store.size;
      },
    } satisfies Storage,
  });
}

beforeEach(() => {
  ensureLocalStorageMock();
});

describe("Neural Map Graph Integrity & 725 Census", () => {
  it("builds exact 725 unique base nodes with zero orphans or dangling edges", () => {
    const graph = buildNeuralGraph({
      entries,
      lang: "en",
      locale: null,
      pioneerLocale: null,
      keepsakeIds: new Set(["phys-light-vision"]),
      pinnedIds: new Set(["entry:phys-light-vision"]),
      userState: { nodes: [], edges: [] },
    });

    expect(graph.census.sciences).toBe(12);
    expect(graph.census.topics).toBe(148);
    expect(graph.census.entries).toBe(515);
    expect(graph.census.pioneers).toBe(50);
    expect(graph.census.totalBase).toBe(725);
    expect(graph.nodes).toHaveLength(725);

    const ids = new Set(graph.nodes.map((n) => n.id));
    expect(ids.size).toBe(725);

    for (const e of graph.edges) {
      expect(ids.has(e.from)).toBe(true);
      expect(ids.has(e.to)).toBe(true);
    }

    // No orphan entries: every entry connects to at least one taxonomy parent
    for (const n of graph.nodes) {
      if (n.kind === "entry") {
        expect((graph.neighbors.get(n.id)?.size ?? 0)).toBeGreaterThan(0);
      }
    }
  });

  it("produces deterministic coordinates and never shifts base nodes when user nodes are added", () => {
    const g1 = buildNeuralGraph({
      entries,
      lang: "en",
      locale: null,
      pioneerLocale: null,
      keepsakeIds: new Set(),
      pinnedIds: new Set(),
      userState: { nodes: [], edges: [] },
    });
    const g2 = buildNeuralGraph({
      entries,
      lang: "en",
      locale: null,
      pioneerLocale: null,
      keepsakeIds: new Set(),
      pinnedIds: new Set(),
      userState: {
        nodes: [{ id: "user:test-1", label: "My Reflection", note: "Note", targetIds: ["entry:phys-light-vision"], createdAt: 1 }],
        edges: [],
      },
    });

    for (const n1 of g1.nodes) {
      const n2 = g2.nodeMap.get(n1.id);
      expect(n2).toBeDefined();
      expect(n2!.x).toBe(n1.x);
      expect(n2!.y).toBe(n1.y);
      expect(n2!.z).toBe(n1.z);
    }
  });
});

describe("30,000-Node Scale Fixture, LOD Caps & Lazy Shards", () => {
  it("enforces <=300 nodes, <=400 edges, <=40 labels across all LOD tiers on a 30k-node/60k-edge graph", () => {
    const nodes: NeuralNode[] = [];
    const edges: NeuralEdge[] = [];
    const nodeMap = new Map<string, NeuralNode>();
    const neighbors = new Map<string, Set<string>>();

    for (let i = 0; i < 30_000; i++) {
      const kind = i < 12 ? "science" : i < 160 ? "topic" : "entry";
      const n: NeuralNode = {
        id: `n:${i}`,
        rawId: `${i}`,
        kind,
        label: `Node ${i}`,
        subLabel: `Sub ${i}`,
        scienceId: `sci-${i % 12}`,
        x: ((i * 73) % 800) - 400,
        y: ((i * 137) % 800) - 400,
        z: ((i * 211) % 800) - 400,
        radius: 4,
      };
      nodes.push(n);
      nodeMap.set(n.id, n);
      neighbors.set(n.id, new Set());
    }
    for (let i = 0; i < 60_000; i++) {
      const from = `n:${i % 30_000}`;
      const to = `n:${(i * 7 + 1) % 30_000}`;
      edges.push({ id: `e:${i}`, from, to, kind: i % 5 === 0 ? "pioneer" : "taxonomy" });
    }

    const syntheticGraph: NeuralGraph = {
      nodes,
      edges,
      nodeMap,
      neighbors,
      census: { sciences: 12, topics: 148, entries: 29840, pioneers: 0, user: 0, totalBase: 30_000 },
    };

    for (const zoom of [0.5, 1.2, 2.2]) {
      const frame = projectAndCullFrame(
        syntheticGraph,
        { yaw: 0.3, pitch: -0.2, zoom, panX: 0, panY: 0, mode: "2.5d" },
        { width: 360, height: 520 },
        { filter: "all", scienceFilter: "all", query: "", selectedId: null, focusMode: false },
      );
      expect(frame.projected.length).toBeLessThanOrEqual(HARD_MAX_DRAWN_NODES);
      expect(frame.edges.length).toBeLessThanOrEqual(HARD_MAX_DRAWN_EDGES);
      expect(frame.labels.length).toBeLessThanOrEqual(HARD_MAX_DRAWN_LABELS);
      expect(frame.labels.length).toBeLessThanOrEqual(LOD_TIERS[frame.tier].maxLabels);
      expect(frame.edges.length).toBeLessThanOrEqual(LOD_TIERS[frame.tier].maxEdges);
    }
  });

  it("caps loaded extended shards to 3 via LRU and degrades gracefully when search index fails", async () => {
    let fetches = 0;
    const mgr = new ExtendedCorpusManager(async (url) => {
      fetches++;
      if (url.includes("search-index")) {
        return new Response("Not Found", { status: 404 });
      }
      const sci = url.split("neural-shard-")[1].replace(".json", "");
      return new Response(JSON.stringify({ scienceId: sci, nodes: [], edges: [], crossScienceStubs: [] }), { status: 200 });
    });

    const idxRes = await mgr.loadSearchIndex();
    expect(idxRes.degraded).toBe(true);
    expect(idxRes.items).toEqual([]);

    await mgr.loadShard("physics");
    await mgr.loadShard("astronomy");
    await mgr.loadShard("biology");
    await mgr.loadShard("chemistry");
    expect(mgr.loadedShardIds().length).toBe(MAX_LOADED_SHARDS);
    expect(mgr.loadedShardIds()).toEqual(["astronomy", "biology", "chemistry"]);
    expect(fetches).toBe(5);
  });
});

describe("Custom Nodes, Keepsake Privacy Canary, Import Safety & QR Caps", () => {
  it("never leaks keepsake or private notes into .qscience or QR share packages", () => {
    localStorage.setItem("sci-qh-keepsake", JSON.stringify([{ id: "phys-light-vision", night: 1, addedDay: "2026-12-14" }]));
    localStorage.setItem("sci-qh-notes", JSON.stringify({ "phys-light-vision": "PRIVATE_CANARY_NOTE" }));

    const pkgDefault = buildNeuralSharePackage(
      { nodes: [{ id: "user:a", label: "Public Note", note: "Study", targetIds: ["entry:phys-light-vision"], createdAt: 1 }], edges: [] },
      ["entry:phys-light-vision"],
      { includeBookmarks: false },
    );
    expect(pkgDefault.pinnedIds).toBeUndefined();
    expect(JSON.stringify(pkgDefault)).not.toContain("PRIVATE_CANARY_NOTE");

    const pkgOptIn = buildNeuralSharePackage(
      { nodes: [{ id: "user:a", label: "Public Note", note: "Study", targetIds: ["entry:phys-light-vision"], createdAt: 1 }], edges: [] },
      ["entry:phys-light-vision"],
      { includeBookmarks: true },
    );
    expect(pkgOptIn.pinnedIds).toEqual(["entry:phys-light-vision"]);
    expect(JSON.stringify(pkgOptIn)).not.toContain("PRIVATE_CANARY_NOTE");

    const qr = encodeNeuralQrPayload(pkgOptIn);
    expect(qr.ok).toBe(true);
    if (qr.ok) {
      expect(qr.bytes).toBeLessThanOrEqual(QR_MAX_BYTES);
      expect(qr.url).not.toContain("PRIVATE_CANARY_NOTE");
    }
  });

  it("resets only sci-qh-neural-user on corrupt storage while leaving keepsake and notes untouched", () => {
    localStorage.setItem("sci-qh-keepsake", JSON.stringify([{ id: "phys-light-vision", night: 1, addedDay: "2026-12-14" }]));
    localStorage.setItem("sci-qh-notes", JSON.stringify({ "phys-light-vision": "PRIVATE_CANARY_NOTE" }));
    localStorage.setItem(NEURAL_USER_STORAGE_KEY, "{corrupt-json");

    const res = loadUserNeuralState();
    expect(res.resetNotice).toBe(true);
    expect(res.state).toEqual({ nodes: [], edges: [] });
    expect(localStorage.getItem(NEURAL_USER_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem("sci-qh-keepsake")).toContain("phys-light-vision");
    expect(localStorage.getItem("sci-qh-notes")).toContain("PRIVATE_CANARY_NOTE");
  });

  it("enforces QR caps, .qscience caps, plain-text sanitization, and Merge/Conflict/Undo", () => {
    expect(validateNodeTitle("   ").ok).toBe(false);
    expect(validateNodeTitle("a".repeat(81)).ok).toBe(false);
    expect(sanitizePlainText("<script>alert(1)</script>Hello\u202E", 80)).toBe("alert(1)Hello");

    const existing = new Set<string>();
    const id1 = makeUserNodeId("تأمل", existing);
    existing.add(id1);
    const id2 = makeUserNodeId("تأمل", existing);
    expect(id1).not.toBe(id2);

    // QR cap rejection (> 10 nodes)
    const bigNodes = Array.from({ length: QR_MAX_NODES + 1 }, (_, i) => ({
      id: `user:n${i}`,
      label: `Node ${i}`,
      note: "",
      targetIds: [],
      createdAt: i,
    }));
    const overQr = encodeNeuralQrPayload(buildNeuralSharePackage({ nodes: bigNodes, edges: [] }, []));
    expect(overQr.ok).toBe(false);

    // .qscience > 100 nodes rejected
    const tooMany = Array.from({ length: MAX_USER_NODES + 1 }, (_, i) => ({ id: `user:x${i}`, label: `X${i}`, note: "", targetIds: [], createdAt: i }));
    const overFile = parseNeuralPack(JSON.stringify({ version: 1, kind: "sci-qh-neural-pack", nodes: tooMany, edges: [] }), new Set());
    expect(overFile.ok).toBe(false);

    // Invalid edges dropped + conflict + undo
    const validIds = new Set(["entry:phys-light-vision"]);
    const preview = parseNeuralPack(
      JSON.stringify({
        version: 1,
        kind: "sci-qh-neural-pack",
        title: "Test",
        nodes: [{ id: "user:dup", label: "Incoming", note: "Hi", targetIds: ["entry:phys-light-vision"] }],
        edges: [
          { from: "user:dup", to: "entry:phys-light-vision" },
          { from: "user:dup", to: "entry:non-existent-id" },
        ],
        pinnedIds: ["entry:phys-light-vision"],
      }),
      validIds,
      new Set(["user:dup"]),
    );
    expect(preview.ok).toBe(true);
    expect(preview.droppedInvalidEdges).toBe(1);
    expect(preview.conflicts).toBe(1);

    const applied = applyNeuralImport(
      { nodes: [{ id: "user:dup", label: "Existing", note: "", targetIds: [], createdAt: 1 }], edges: [] },
      [],
      preview,
      "merge",
      "keep-both",
    );
    expect(applied.nextState.nodes).toHaveLength(2);
    expect(applied.undoState.nodes).toHaveLength(1);
  });
});

describe("14-Language Completeness & Routing", () => {
  it("has all Neural Map keys translated cleanly across all 14 languages", () => {
    const keys: MsgKey[] = [
      "neuralMapTitle",
      "neuralMapSub",
      "neuralMapLoadingStage1",
      "neuralMapSkip",
      "neuralMapReady",
      "neuralMapListToggle",
      "neuralMapQrOverCap",
      "neuralMapShareSummary",
      "neuralMapImportPreview",
      "neuralMapUndoImport",
    ];
    expect(LANGUAGES).toHaveLength(14);
    for (const l of LANGUAGES) {
      for (const k of keys) {
        expect(t(l.code, k).trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("parses #/map and #/map?focus=:id routes", () => {
    expect(parseHash("#/map")).toEqual({ name: "map", focus: undefined });
    expect(parseHash("#/map?focus=entry%3Aphys-light-vision")).toEqual({
      name: "map",
      focus: "entry:phys-light-vision",
    });
  });
});
