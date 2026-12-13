import type { Entry } from "../lib/types";
import { href } from "../lib/router";
import { scienceCounts, taxonomy } from "../lib/taxonomy";
import { t, type LangCode } from "../lib/i18n";
import { scienceName } from "../lib/i18n-taxonomy";
import { ScienceIcon } from "./icons";

/** 2-column grid of the 12 sciences, gold line icon + counts. */
export function ScienceGrid({ entries, lang }: { entries: Entry[]; lang: LangCode }) {
  return (
    <div className="science-grid">
      {taxonomy.sciences.map((science) => {
        const c = scienceCounts(entries, science.id);
        return (
          <a key={science.id} className="science-card" href={href.science(science.id)}>
            <span className="science-card__icon"><ScienceIcon icon={science.icon} /></span>
            <span className="science-card__title">{scienceName(lang, science.id, science.name)}</span>
            <span className="science-card__counts">
              {t(lang, "ayahsHadithCounts", { a: c.ayahs, h: c.hadith })}
            </span>
          </a>
        );
      })}
    </div>
  );
}
