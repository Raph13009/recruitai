import Link from "next/link";
import { cn } from "@/lib/utils";

const BAR_HEIGHTS = [0.35, 0.7, 1, 0.55, 0.85, 0.4, 0.75];

/** Voice bars for live-call UI only — not the product logo. */
export function Waveform({ className, animated = false }: { className?: string; animated?: boolean }) {
  return (
    <span aria-hidden className={cn("inline-flex items-center gap-[3px]", className)}>
      {BAR_HEIGHTS.map((height, i) => (
        <span
          key={i}
          className={cn("block w-[3px] origin-center rounded-full bg-current", animated && "motion-safe:animate-voice-bar")}
          style={{
            height: `${height * 100}%`,
            animationDuration: animated ? `${1.1 + (i % 3) * 0.25}s` : undefined,
            animationDelay: animated ? `${i * 0.08}s` : undefined,
          }}
        />
      ))}
    </span>
  );
}

/** Stylized S mark from the Siveva identity. Color via `currentColor`. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 355 335"
      className={cn("size-8 shrink-0", className)}
      aria-hidden
      focusable="false"
    >
      <g transform="translate(0 335) scale(0.1 -0.1)" fill="currentColor">
        <path d="M1575 3019 c-190 -7 -272 -20 -395 -65 -170 -61 -280 -131 -405 -259 -102 -104 -162 -200 -208 -333 -26 -76 -31 -105 -35 -223 -4 -116 -1 -149 17 -220 87 -344 379 -612 766 -701 82 -19 128 -21 548 -25 285 -3 457 -1 457 5 0 5 -23 40 -50 78 l-50 69 -428 5 -427 5 -95 32 c-168 57 -315 153 -410 268 -74 89 -115 163 -147 265 -22 71 -27 103 -26 195 0 157 32 255 128 390 114 160 316 287 540 338 86 20 126 21 843 24 413 2 752 2 752 -2 0 -3 -46 -76 -102 -163 -56 -86 -143 -222 -193 -302 -50 -80 -99 -157 -109 -172 l-18 -27 64 -33 c35 -18 66 -34 69 -36 4 -1 105 151 224 340 120 189 247 388 282 442 34 55 60 102 57 105 -8 8 -1424 8 -1649 0z" />
        <path d="M1154 2135 c3 -9 26 -45 51 -80 l46 -63 422 -5 c475 -4 479 -5 643 -82 227 -106 380 -284 449 -520 37 -128 38 -286 1 -400 -60 -190 -198 -345 -381 -431 -154 -71 -104 -68 -983 -71 -648 -3 -792 -2 -786 9 22 39 107 170 251 388 l163 245 -68 32 c-37 17 -70 29 -73 27 -8 -5 -299 -443 -447 -674 l-119 -185 861 -3 c549 -2 894 1 952 8 338 38 610 226 745 514 96 205 89 495 -16 723 -128 276 -360 466 -674 551 -96 26 -97 26 -570 30 -435 3 -473 2 -467 -13z" />
      </g>
    </svg>
  );
}

/** Full stacked lockup (mark + SIVEVA) for splash / marketing spots. */
export function BrandLockup({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex flex-col items-center gap-2", className)}>
      <BrandMark className="size-14" />
      <span className="text-[0.7rem] font-semibold uppercase tracking-[0.42em] text-current">Siveva</span>
    </span>
  );
}

/** Logo + wordmark for headers/footers. Pass `href={null}` during an interview. */
export function Brand({ href = "/", className }: { href?: string | null; className?: string }) {
  const content = (
    <>
      <BrandMark className="size-8" />
      <span className="text-[0.95rem] font-semibold uppercase tracking-[0.28em]">Siveva</span>
    </>
  );
  const classes = cn("inline-flex items-center gap-3 text-current", className);
  return href === null ? (
    <span className={classes}>{content}</span>
  ) : (
    <Link href={href} className={classes} aria-label="Siveva — accueil">
      {content}
    </Link>
  );
}
