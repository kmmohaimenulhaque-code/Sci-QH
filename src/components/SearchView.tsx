import { useMemo, useState } from "react";
import type { Entry } from "../lib/types";
import { href } from "../lib/router";
import { entryReference, resolvePath, searchEntries, STRENGTH_LABEL } from "../lib/taxonomy";
import { UiIcon } from "./icons";

interface Props {
  entries: Entry[];
  initialQuery: string;
  initialType: "all" | "ayah" | "hadith";
}

/** Mockup 02 search bar + All/Ayahs/Hadith filter pills over entry rows. */
export function SearchView({ entries, initialQuery, initialType }: Props) {
  const [query, setQuery] = useState(initialQuery);
  const [type, setType] = useState<"all" | "ayah" | "hadith">(initialType);

  const results = useMemo(() => {
    const found = searchEntries(entries, query);
    return type === "all" ? found : found.filter((e) => e.type === type);
  }, [entries, query, type]);

  return (
    <section>
      <h1 className="lesson-title">Search</h1>
      <p className="share-sheet__sub">References, keywords, topics — e.g. “23:12”, “Bukhari 3208”, “embryology”</p>
      <div className="search-bar">
        <UiIcon name="search" size={18} />
        <input
          type="search" value={query} autoFocus
          placeholder="Search verses, hadith, or sciences…"
          aria-label="Search verses, hadith, or sciences"
          onChange={(e) => setQuery(e.target.value)}
        />
        <UiIcon name="sliders" size={18} />
      </div>
      <div className="filter-row" role="group" aria-label="Filter by type">
        {(["all", "ayah", "hadith"] as const).map((t) => (
          <button key={t} className={`filter-pill${type === t ? " is-active" : ""}`}
            onClick={() => setType(t)}>
            {t === "all" ? "All" : t === "ayah" ? "Ayahs" : "Hadith"}
          </button>
        ))}
      </div>

      <p className="muted result-count">
        {results.length} {results.length === 1 ? "result" : "results"}
        {query.trim() ? ` for “${query.trim()}”` : ""}
      </p>

      {results.length === 0 ? (
        <div className="panel empty-state">
          <p>No entries match. Try a surah:ayah reference, a hadith book and number, or a topic word.</p>
        </div>
      ) : (
        <div className="topic-list">
          {results.map((e) => {
            const { science, subcategory, topic } = resolvePath(e.topicPath);
            return (
              <a key={e.id} className="topic-row" href={href.entry(e.id)}>
                <span className="topic-row__main">
                  <span className="ref-badge">{entryReference(e)}</span>
                  <span className="topic-row__title">{e.title}</span>
                  <span className="topic-row__desc">
                    {[science?.name, subcategory?.name, topic?.name].filter(Boolean).join(" › ")}
                    {" · "}{STRENGTH_LABEL[e.strength]}
                  </span>
                </span>
                <UiIcon name="chevR" size={18} />
              </a>
            );
          })}
        </div>
      )}
    </section>
  );
}
