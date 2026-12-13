import { Fragment } from "react";

export interface Crumb { label: string; href?: string }

/** Mockups 02/03/07: HOME › BIOLOGY › HUMAN BODY uppercase breadcrumb. */
export function Breadcrumbs({ crumbs }: { crumbs: Crumb[] }) {
  return (
    <nav className="breadcrumb" aria-label="Breadcrumb">
      {crumbs.map((crumb, i) => (
        <Fragment key={`${crumb.label}-${i}`}>
          {i > 0 && <span aria-hidden="true">›</span>}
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
