import { Fragment } from "react";
import { t, type LangCode } from "../lib/i18n";

export interface Crumb { label: string; href?: string }

/** Uppercase breadcrumb; separator mirrors in RTL languages. */
export function Breadcrumbs({ crumbs, lang }: { crumbs: Crumb[]; lang: LangCode }) {
  // Bidi mirroring flips › to ‹ visually in RTL, so DOM stays ›.
  const sep = "›";
  return (
    <nav className="breadcrumb" aria-label={t(lang, "breadcrumb")}>
      {crumbs.map((crumb, i) => (
        <Fragment key={`${crumb.label}-${i}`}>
          {i > 0 && <span aria-hidden="true">{sep}</span>}
          {crumb.href && i < crumbs.length - 1 ? (
            <a href={crumb.href} className="breadcrumb__link">{crumb.label}</a>
          ) : (
            <span className={i === crumbs.length - 1 ? "current" : undefined}>{crumb.label}</span>
          )}
        </Fragment>
      ))}
    </nav>
  );
}
