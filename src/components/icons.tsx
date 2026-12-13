// Gold line SVG icons: the 12 taxonomy icon keys + small UI icons.
// Simple 24x24 stroke drawings, currentColor so CSS sets the gold.
import type { ReactNode } from "react";

function Svg({ children, size = 24 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

const PATHS: Record<string, ReactNode> = {
  // Physics
  atom: (<>
    <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
    <ellipse cx="12" cy="12" rx="10" ry="4.2" />
    <ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(60 12 12)" />
    <ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(120 12 12)" />
  </>),
  // Chemistry
  flask: (<>
    <path d="M10 3h4M10.5 3v5.2L5.6 17a2 2 0 0 0 1.8 3h9.2a2 2 0 0 0 1.8-3L13.5 8.2V3" />
    <path d="M8 14h8" /><circle cx="11" cy="17" r="0.6" fill="currentColor" /><circle cx="14" cy="15.6" r="0.6" fill="currentColor" />
  </>),
  // Mathematics
  geometry: (<>
    <path d="M4 20V6a2 2 0 0 1 2-2h14" /><path d="M4 20h16" />
    <path d="M4 20a16 16 0 0 1 16-16" /><path d="M14 20v-6h6" />
  </>),
  // Biology
  dna: (<>
    <path d="M7 3c0 6 10 6 10 12M17 3c0 6-10 6-10 12M7 15c0 3 1.5 4.5 3 6M17 15c0 3-1.5 4.5-3 6" />
    <path d="M8.5 6h7M8 9.5h8M8 14.5h8M8.5 18h7" />
  </>),
  // Neuroscience
  brain: (<>
    <path d="M9 4a3 3 0 0 0-3 3 3.5 3.5 0 0 0-1 6.8A3.5 3.5 0 0 0 8 20c.6 0 1-.4 1-1V6c0-1.1 0-2 0-2Z" />
    <path d="M15 4a3 3 0 0 1 3 3 3.5 3.5 0 0 1 1 6.8A3.5 3.5 0 0 1 16 20c-.6 0-1-.4-1-1V6c0-1.1 0-2 0-2Z" />
    <path d="M6.5 9.5c1 .3 2 0 2.5-1M17.5 9.5c-1 .3-2 0-2.5-1" />
  </>),
  // Astronomy
  moon: (<>
    <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z" />
    <path d="M17.5 4l.6 1.7L19.8 6.3l-1.7.6-.6 1.7-.6-1.7-1.7-.6 1.7-.6Z" />
  </>),
  // Geology
  crystal: (<>
    <path d="M12 3l4 6-4 12L8 9Z" /><path d="M8 9h8M12 3v18M8 9l4 3 4-3" />
    <path d="M5 21h14" />
  </>),
  // Medicine
  caduceus: (<>
    <path d="M12 6v15" /><circle cx="12" cy="4" r="1.6" />
    <path d="M12 9c-3-2.5-6-2-8 .5 2 .3 3.5-.3 4.5-1.2M12 9c3-2.5 6-2 8 .5-2 .3-3.5-.3-4.5-1.2" />
    <path d="M9 12c2 1.6 4 1.6 6 0M9 15.5c2 1.6 4 1.6 6 0" />
  </>),
  // Psychology
  mind: (<>
    <path d="M15 21v-3a5 5 0 0 0-1-3.2A7 7 0 1 0 7 12c0 2 1 3 2 4.5V21" />
    <path d="M12 8a2.5 2.5 0 0 1 2.5 2.5c0 1.5-1 2-1 3.5" /><circle cx="12" cy="8" r="0.4" fill="currentColor" />
  </>),
  // Ecology
  globe: (<>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.7 2.6 4 5.7 4 9s-1.3 6.4-4 9c-2.7-2.6-4-5.7-4-9s1.3-6.4 4-9Z" />
  </>),
  // Computer Science
  chip: (<>
    <rect x="7" y="7" width="10" height="10" rx="1.5" /><rect x="10.5" y="10.5" width="3" height="3" />
    <path d="M9 7V3.5M12 7V3.5M15 7V3.5M9 20.5V17M12 20.5V17M15 20.5V17M7 9H3.5M7 12H3.5M7 15H3.5M20.5 9H17M20.5 12H17M20.5 15H17" />
  </>),
  // Engineering
  cube: (<>
    <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9Z" /><path d="M4 7.5l8 4.5 8-4.5M12 12v9" />
    <circle cx="12" cy="7.5" r="1" />
  </>),
};

export function ScienceIcon({ icon, size = 26 }: { icon: string; size?: number }) {
  return <Svg size={size}>{PATHS[icon] ?? PATHS.cube}</Svg>;
}

const UI: Record<string, ReactNode> = {
  home: <path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1Z" />,
  search: (<><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.8-3.8" /></>),
  import: (<><path d="M12 4v11M7 11l5 5 5-5" /><path d="M4 20h16" /></>),
  vault: (<><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 9h16M10 14h4" /></>),
  share: (<><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="6" r="2.5" /><circle cx="18" cy="18" r="2.5" /><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6" /></>),
  bookmark: <path d="M7 4h10v16l-5-4-5 4Z" />,
  back: <path d="M15 5l-7 7 7 7" />,
  chevR: <path d="M9 5l7 7-7 7" />,
  chevL: <path d="M15 5l-7 7 7 7" />,
  check: <path d="M4.5 12.5l5 5L19.5 7" />,
  shield: (<><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6Z" /><path d="M9 12l2.2 2.2L15.5 10" /></>),
  sync: (<><path d="M20 12a8 8 0 1 1-2.3-5.6M20 3v4h-4" /></>),
  gear: (<><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" /></>),
  play: <path d="M8 5v14l11-7Z" />,
  pause: <path d="M8 5v14M16 5v14" />,
  star: <path d="M12 4l2.3 4.9 5.2.7-3.8 3.6.9 5.3L12 16l-4.6 2.5.9-5.3L4.5 9.6l5.2-.7Z" />,
  download: (<><path d="M12 4v11M7 11l5 5 5-5" /><path d="M5 20h14" /></>),
  upload: (<><path d="M12 15V4M7 8l5-5 5 5" /><path d="M5 20h14" /></>),
  copy: (<><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></>),
  link: (<><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></>),
  sliders: (<><path d="M5 7h9M18 7h1M5 12h3M12 12h7M5 17h11M20 17h-1" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="17" r="2" /></>),
  book: (<><path d="M5 4h13v16H5z" /><path d="M5 4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2" /></>),
  lock: (<><rect x="6" y="11" width="12" height="9" rx="2" /><path d="M9 11V8a3 3 0 0 1 6 0v3" /></>),
  x: <path d="M6 6l12 12M18 6L6 18" />,
  info: (<><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>),
};

export function UiIcon({ name, size = 20 }: { name: keyof typeof UI; size?: number }) {
  return <Svg size={size}>{UI[name]}</Svg>;
}

/** Geometric eight-point star mark used in headers / empty states. */
export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M12 2l2.4 5.2L20 5l-2.2 5.6L23 12l-5.2 2.4L20 20l-5.6-2.2L12 23l-2.4-5.2L4 20l2.2-5.6L1 12l5.2-2.4L4 4l5.6 2.2Z" transform="scale(0.92) translate(1 1)" />
      <circle cx="12" cy="12" r="3" />
    </Svg>
  );
}
