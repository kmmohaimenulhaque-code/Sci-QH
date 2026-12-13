import type { Entry } from "../lib/types";
import { href } from "../lib/router";
import { scienceCounts, taxonomy } from "../lib/taxonomy";
import { ScienceIcon } from "./icons";

/** Mockup 01: 2-column grid of the 12 sciences, gold line icon + counts. */
export function ScienceGrid({ entries }: { entries: Entry[] }) {
  return (
    <div className="science-grid">
      {taxonomy.sciences.map((science) => {
        const c = scienceCounts(entries, science.id);
        return (
          <a key={science.id} className="science-card" href={href.science(science.id)}>
            <span className="science-card__icon"><ScienceIcon icon={science.icon} /></span>
            <span className="science-card__title">{science.name}</span>
            <span className="science-card__counts">
              {c.ayahs} ayahs · {c.hadith} hadith
            </span>
          </a>
        );
      })}
    </div>
  );
}
