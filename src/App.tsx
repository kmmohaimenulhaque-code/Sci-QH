import { useCallback, useEffect, useState } from "react";
import type { Entry } from "./lib/types";
import { href, navigate, useHashRoute, type Route } from "./lib/router";
import {
  bundledEntries, findScience, findSubcategory, findTopic, resolvePath,
  subcategoryCounts, taxonomy, topicCounts,
} from "./lib/taxonomy";
import {
  ensureSeeded, getSettings, putEntries, saveSettings,
  DEFAULT_SETTINGS, type Lang, type Settings,
} from "./lib/store";
import { maybeAutoRefresh } from "./lib/quran";
import { ScienceGrid } from "./components/ScienceGrid";
import { Breadcrumbs } from "./components/Breadcrumbs";
import { EntryCard } from "./components/EntryCard";
import { ShareSheet } from "./components/ShareSheet";
import { ImportPreview } from "./components/ImportPreview";
import { VaultSettings } from "./components/VaultSettings";
import { SearchView } from "./components/SearchView";
import { BrandMark, ScienceIcon, UiIcon } from "./components/icons";

export default function App() {
  const route = useHashRoute();
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    (async () => {
      const [seeded, saved] = await Promise.all([ensureSeeded(bundledEntries), getSettings()]);
      setEntries(seeded);
      setSettings(saved);
      // 7-day Content Sync refresh check (silent when offline/unconfigured).
      maybeAutoRefresh().catch(() => undefined);
    })();
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    document.documentElement.style.setProperty("--arabic-size", `${settings.arabicSizeRem}rem`);
  }, [settings.arabicSizeRem]);

  const updateSettings = useCallback((next: Settings) => {
    setSettings(next);
    saveSettings(next).catch(() => undefined);
  }, []);

  const toggleBookmark = useCallback((id: string) => {
    setSettings((prev) => {
      const bookmarks = prev.bookmarks.includes(id)
        ? prev.bookmarks.filter((b) => b !== id)
        : [...prev.bookmarks, id];
      const next = { ...prev, bookmarks };
      saveSettings(next).catch(() => undefined);
      return next;
    });
  }, []);

  const onImported = useCallback(async (merged: Entry[]) => {
    await putEntries(merged);
    setEntries(merged);
  }, []);

  const cardProps = {
    lang: settings.lang,
    onLangChange: (lang: Lang) => updateSettings({ ...settings, lang }),
    onToggleBookmark: toggleBookmark,
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href={href.home}>
          <span className="brand-mark"><BrandMark size={28} /></span>
          <span>
            <span className="brand-title">Ayat &amp; Science</span>
            <span className="pill-offline brand-pill">{online ? "Offline Ready" : "Offline"}</span>
          </span>
        </a>
        <nav className="topbar-nav" aria-label="Primary">
          <a href={href.home} className={route.name === "home" || route.name === "science" ? "is-active" : ""}>Home</a>
          <a href={href.search()} className={route.name === "search" ? "is-active" : ""}>Search</a>
          <a href={href.import} className={route.name === "import" ? "is-active" : ""}>Import</a>
          <a href={href.vault} className={route.name === "vault" ? "is-active" : ""}>Vault</a>
        </nav>
        <a className="icon-btn topbar-gear" href={href.vault} aria-label="Vault and settings">
          <UiIcon name="gear" size={22} />
        </a>
      </header>

      <main className="desktop-grid">
        <aside className="panel sidebar" aria-label="12-science taxonomy">
          <div className="science-box__label">12-Science Taxonomy</div>
          <nav className="taxonomy-tree">
            {taxonomy.sciences.map((science, i) => {
              const active = "scienceId" in route && route.scienceId === science.id;
              return (
                <div key={science.id}>
                  <a href={href.science(science.id)} className={`taxonomy-tree__science${active ? " is-active" : ""}`}>
                    <ScienceIcon icon={science.icon} size={18} />
                    <span>{i + 1}. {science.name}</span>
                  </a>
                  {active && science.subcategories.map((sub) => (
                    <a key={sub.id} href={href.subcategory(science.id, sub.id)}
                      className={`taxonomy-tree__sub${"subId" in route && route.subId === sub.id ? " is-active" : ""}`}>
                      {sub.name}
                    </a>
                  ))}
                </div>
              );
            })}
          </nav>
          <p className="muted sidebar-foot">
            {entries ? `${entries.length} entries on this device` : "Loading…"}
          </p>
        </aside>

        <section className="content-column">
          {entries === null ? (
            <div className="panel empty-state"><p>Opening your offline vault…</p></div>
          ) : (
            <RouteView
              route={route} entries={entries} settings={settings}
              cardProps={cardProps} onImported={onImported}
              onSettingsChange={updateSettings}
            />
          )}
        </section>

        <aside className="right-rail" aria-label="Offline archive and sharing">
          <div className="panel">
            <div className="science-box__label">Offline Archive</div>
            <p className="muted">
              {entries
                ? `${entries.filter((e) => e.type === "ayah").length} ayah links · ${entries.filter((e) => e.type === "hadith").length} hadith entries, stored on this device.`
                : "Loading…"}
            </p>
            <p className="muted">Quran text syncs to your device only; packs never carry it.</p>
          </div>
          <div className="panel">
            <div className="science-box__label">Share &amp; Preserve</div>
            <p className="muted">Zero-server transfer by chunked QR or .qscience file.</p>
            <a className="btn-gold" href={href.shareCollection}>
              <UiIcon name="share" size={16} /> Share Collection
            </a>
            <a className="btn-outline-gold btn-block" href={href.import}>
              <UiIcon name="import" size={16} /> Import a Pack
            </a>
          </div>
          {settings.bookmarks.length > 0 && entries && (
            <div className="panel">
              <div className="science-box__label">Saved</div>
              {settings.bookmarks.map((id) => {
                const e = entries.find((x) => x.id === id);
                return e ? (
                  <a key={id} className="saved-row" href={href.entry(id)}>{e.title}</a>
                ) : null;
              })}
            </div>
          )}
        </aside>
      </main>

      <nav className="bottom-nav" aria-label="Primary">
        <button className={route.name === "home" || route.name === "science" || route.name === "subcategory" || route.name === "topic" ? "is-active" : ""}
          onClick={() => navigate("/")}>
          <UiIcon name="home" size={22} />Home
        </button>
        <button className={route.name === "search" ? "is-active" : ""} onClick={() => navigate("/search")}>
          <UiIcon name="search" size={22} />Search
        </button>
        <button className={route.name === "import" ? "is-active" : ""} onClick={() => navigate("/import")}>
          <UiIcon name="import" size={22} />Import
        </button>
        <button className={route.name === "vault" ? "is-active" : ""} onClick={() => navigate("/vault")}>
          <UiIcon name="vault" size={22} />Vault
        </button>
      </nav>
    </div>
  );
}

interface ViewProps {
  route: Route;
  entries: Entry[];
  settings: Settings;
  cardProps: {
    lang: Lang;
    onLangChange: (lang: Lang) => void;
    onToggleBookmark: (id: string) => void;
  };
  onImported: (merged: Entry[], summary: string) => Promise<void>;
  onSettingsChange: (s: Settings) => void;
}

function RouteView({ route, entries, settings, cardProps, onImported, onSettingsChange }: ViewProps) {
  const relatedFor = (entry: Entry) =>
    entry.relatedIds
      .map((id) => entries.find((e) => e.id === id))
      .filter((e): e is Entry => !!e);

  const cards = (list: Entry[]) => (
    <div className="entry-list">
      {list.map((entry) => (
        <EntryCard
          key={entry.id} entry={entry} {...cardProps}
          related={relatedFor(entry)}
          bookmarked={settings.bookmarks.includes(entry.id)}
        />
      ))}
    </div>
  );

  switch (route.name) {
    case "home":
      return (
        <>
          <div className="home-head">
            <h1 className="lesson-title">Ayat &amp; Science</h1>
            <span className="pill-offline">Offline Ready</span>
          </div>
          <a className="search-bar search-bar--link" href={href.search()}>
            <UiIcon name="search" size={18} />
            <span className="search-bar__placeholder">Search verses, hadith, or sciences…</span>
            <UiIcon name="sliders" size={18} />
          </a>
          <ScienceGrid entries={entries} />
          <p className="muted home-note">
            Quran verses and hadith of the six books, sorted by science. No accounts, no tracking, no ads —
            everything works offline after first sync.
          </p>
        </>
      );

    case "science": {
      const science = findScience(route.scienceId);
      if (!science) return <NotFound what="science" />;
      return (
        <>
          <Breadcrumbs crumbs={[{ label: "Home", href: href.home }, { label: science.name }]} />
          <div className="page-head">
            <h1 className="lesson-title">{science.name}</h1>
            <a className="icon-btn" href={href.shareScience(science.id)} aria-label={`Share ${science.name}`}>
              <UiIcon name="share" size={20} />
            </a>
          </div>
          <p className="share-sheet__sub">Exploring {science.name.toLowerCase()} and scriptural wisdom</p>
          <div className="topic-list">
            {science.subcategories.map((sub) => {
              const c = subcategoryCounts(entries, science.id, sub.id);
              return (
                <a key={sub.id} className="topic-row" href={href.subcategory(science.id, sub.id)}>
                  <span className="topic-row__main">
                    <span className="ref-badge">{c.ayahs} Ayahs · {c.hadith} Hadith</span>
                    <span className="topic-row__title">{sub.name}</span>
                    <span className="topic-row__desc">{sub.topics.map((t) => t.name).join(" · ")}</span>
                  </span>
                  <UiIcon name="chevR" size={18} />
                </a>
              );
            })}
          </div>
        </>
      );
    }

    case "subcategory": {
      const science = findScience(route.scienceId);
      const sub = science && findSubcategory(science, route.subId);
      if (!science || !sub) return <NotFound what="subcategory" />;
      return (
        <>
          <Breadcrumbs crumbs={[
            { label: "Home", href: href.home },
            { label: science.name, href: href.science(science.id) },
            { label: sub.name },
          ]} />
          <div className="page-head">
            <h1 className="lesson-title">{sub.name}</h1>
            <a className="icon-btn" href={href.shareSubcategory(science.id, sub.id)} aria-label={`Share ${sub.name}`}>
              <UiIcon name="share" size={20} />
            </a>
          </div>
          <p className="share-sheet__sub">{science.name} · {sub.topics.length} topics</p>
          <div className="topic-list">
            {sub.topics.map((topic) => {
              const c = topicCounts(entries, science.id, sub.id, topic.id);
              return (
                <a key={topic.id} className="topic-row" href={href.topic(science.id, sub.id, topic.id)}>
                  <span className="topic-row__main">
                    <span className="ref-badge">{c.ayahs} Ayahs · {c.hadith} Hadith</span>
                    <span className="topic-row__title">{topic.name}</span>
                    {c.total === 0 && <span className="topic-row__desc">No entries curated here yet.</span>}
                  </span>
                  <UiIcon name="chevR" size={18} />
                </a>
              );
            })}
          </div>
        </>
      );
    }

    case "topic": {
      const science = findScience(route.scienceId);
      const sub = science && findSubcategory(science, route.subId);
      const topic = sub && findTopic(sub, route.topicId);
      if (!science || !sub || !topic) return <NotFound what="topic" />;
      const list = entries.filter(
        (e) => e.topicPath[0] === science.id && e.topicPath[1] === sub.id && e.topicPath[2] === topic.id,
      );
      return (
        <>
          <Breadcrumbs crumbs={[
            { label: science.name, href: href.science(science.id) },
            { label: sub.name, href: href.subcategory(science.id, sub.id) },
            { label: topic.name },
          ]} />
          <div className="page-head">
            <h1 className="lesson-title">{topic.name}</h1>
            <a className="icon-btn" href={href.shareTopic(science.id, sub.id, topic.id)} aria-label={`Share ${topic.name}`}>
              <UiIcon name="share" size={20} />
            </a>
          </div>
          <p className="share-sheet__sub">Scriptural &amp; Scientific Concordance</p>
          {list.length === 0 ? (
            <div className="panel empty-state">
              <p>No entries curated under {topic.name} yet. Import a pack or check another topic.</p>
            </div>
          ) : cards(list)}
        </>
      );
    }

    case "entry": {
      const entry = entries.find((e) => e.id === route.id);
      if (!entry) return <NotFound what="entry" />;
      const { science, subcategory, topic } = resolvePath(entry.topicPath);
      return (
        <>
          <Breadcrumbs crumbs={[
            ...(science ? [{ label: science.name, href: href.science(science.id) }] : []),
            ...(science && subcategory
              ? [{ label: subcategory.name, href: href.subcategory(science.id, subcategory.id) }] : []),
            ...(science && subcategory && topic
              ? [{ label: topic.name, href: href.topic(science.id, subcategory.id, topic.id) }] : []),
          ]} />
          {cards([entry])}
        </>
      );
    }

    case "search":
      return <SearchView key={`${route.q}|${route.type}`} entries={entries}
        initialQuery={route.q} initialType={route.type} />;

    case "import":
      return <ImportPreview existing={entries} onImported={onImported} />;

    case "vault":
      return <VaultSettings entries={entries} settings={settings} onSettingsChange={onSettingsChange} />;

    case "share": {
      const selection = selectShare(entries, route);
      if (!selection) return <NotFound what="share target" />;
      return (
        <ShareSheet
          entries={selection.entries} scope={route.scope}
          scopeLabel={selection.label} deepLinkPath={selection.deepLinkPath}
        />
      );
    }

    default:
      return <NotFound what="page" />;
  }
}

function selectShare(
  entries: Entry[],
  route: Extract<Route, { name: "share" }>,
): { entries: Entry[]; label: string; deepLinkPath: string } | null {
  switch (route.scope) {
    case "card": {
      const entry = entries.find((e) => e.id === route.ids[0]);
      return entry
        ? { entries: [entry], label: entry.title, deepLinkPath: href.entry(entry.id) }
        : null;
    }
    case "science": {
      const science = findScience(route.ids[0]);
      if (!science) return null;
      return {
        entries: entries.filter((e) => e.topicPath[0] === science.id),
        label: science.name, deepLinkPath: href.science(science.id),
      };
    }
    case "subcategory": {
      const science = findScience(route.ids[0]);
      const sub = science && findSubcategory(science, route.ids[1]);
      if (!science || !sub) return null;
      return {
        entries: entries.filter((e) => e.topicPath[0] === science.id && e.topicPath[1] === sub.id),
        label: `${science.name} — ${sub.name}`,
        deepLinkPath: href.subcategory(science.id, sub.id),
      };
    }
    case "topic": {
      const science = findScience(route.ids[0]);
      const sub = science && findSubcategory(science, route.ids[1]);
      const topic = sub && findTopic(sub, route.ids[2]);
      if (!science || !sub || !topic) return null;
      return {
        entries: entries.filter(
          (e) => e.topicPath[0] === science.id && e.topicPath[1] === sub.id && e.topicPath[2] === topic.id,
        ),
        label: `${science.name} — ${topic.name}`,
        deepLinkPath: href.topic(science.id, sub.id, topic.id),
      };
    }
    case "collection":
      return { entries, label: "Full Collection", deepLinkPath: href.home };
  }
}

function NotFound({ what }: { what: string }) {
  return (
    <div className="panel empty-state">
      <BrandMark size={40} />
      <h1 className="lesson-title">Not found</h1>
      <p className="muted">That {what} is not in this device's collection. It may arrive via an imported pack.</p>
      <a className="btn-gold" href={href.home}>Back to the 12 sciences</a>
    </div>
  );
}

