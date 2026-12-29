import type { SVGProps } from "react";

// A handful of hand-drawn line icons (24px grid, 1.75 stroke). No icon library: keeps the look ours.

type P = SVGProps<SVGSVGElement>;

function Svg(props: P) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="square"
      aria-hidden="true"
      {...props}
    />
  );
}

export const BackIcon = (p: P) => (
  <Svg {...p}>
    <path d="M15 5l-7 7 7 7" />
  </Svg>
);
export const PersonIcon = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="8.5" r="3.5" />
    <path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
  </Svg>
);
export const SlidersIcon = (p: P) => (
  <Svg {...p}>
    <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
    <path d="M14 5v4M10 15v4" />
  </Svg>
);
export const PlusIcon = (p: P) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);
export const MinusIcon = (p: P) => (
  <Svg {...p}>
    <path d="M5 12h14" />
  </Svg>
);
export const CheckIcon = (p: P) => (
  <Svg {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Svg>
);
export const ChevronIcon = (p: P) => (
  <Svg {...p}>
    <path d="M9 5l7 7-7 7" />
  </Svg>
);
export const EditIcon = (p: P) => (
  <Svg {...p}>
    <path d="M4 20h4L19 9l-4-4L4 16v4z" />
  </Svg>
);
export const CloseIcon = (p: P) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Svg>
);
export const PlayIcon = (p: P) => (
  <Svg {...p}>
    <path d="M8 5v14l11-7z" />
  </Svg>
);
export const StopIcon = (p: P) => (
  <Svg {...p}>
    <path d="M6 6h12v12H6z" />
  </Svg>
);
export const CloudUpIcon = (p: P) => (
  <Svg {...p}>
    <path d="M8 18.5H6.5a4 4 0 0 1-.4-7.98A6 6 0 0 1 17.7 9a4.75 4.75 0 0 1-.2 9.5H16" />
    <path d="M12 20v-7M9 15.5l3-3 3 3" />
  </Svg>
);
export const ChartIcon = (p: P) => (
  <Svg {...p}>
    <path d="M5 20V13M10 20V6M15 20v-9M20 20V9" />
  </Svg>
);
export const RefreshIcon = (p: P) => (
  <Svg {...p}>
    <path d="M19.5 12a7.5 7.5 0 0 1-13.2 4.9M4.5 12a7.5 7.5 0 0 1 13.2-4.9" />
    <path d="M18 3.5v4h-4M6 20.5v-4h4" />
  </Svg>
);
export const KeyboardDownIcon = (p: P) => (
  <Svg {...p}>
    <path d="M3 4h18v11H3zM7 8h.01M12 8h.01M17 8h.01M8 11.5h8M9 18.5l3 3 3-3" />
  </Svg>
);
