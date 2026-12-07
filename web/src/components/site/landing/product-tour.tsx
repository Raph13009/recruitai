"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface TourStep {
  id: string;
  title: string;
  text: string;
  panel: ReactNode;
}

/** Seconds each step stays on screen before the tour moves on by itself. */
const STEP_SECONDS = 7;

/**
 * Tabs over a product picture. Step titles + texts stay in the HTML for crawlers;
 * only the picture panels swap visually (mockups are aria-hidden — decorative).
 */
export function ProductTour({ steps }: { steps: TourStep[] }) {
  const [active, setActive] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [visible, setVisible] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.35 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const running = visible && !hovered;

  return (
    <div ref={root} onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}>
      <ol className="-mx-6 flex gap-7 overflow-x-auto border-b border-border px-6 [scrollbar-width:none] sm:mx-0 sm:px-0 lg:grid lg:grid-cols-4 lg:gap-6 lg:overflow-visible">
        {steps.map((step, i) => {
          const selected = i === active;
          return (
            <li key={step.id} className="relative shrink-0 pb-4 pt-2 lg:pb-5">
              <button
                type="button"
                onClick={() => setActive(i)}
                className="group w-full text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
              >
                <span className={cn("block text-[17px] transition-colors duration-200", selected ? "text-primary" : "text-foreground/80 group-hover:text-foreground")}>
                  {step.title}
                </span>
                <span className="mt-1.5 block text-[14px] leading-snug text-muted-foreground">{step.text}</span>
              </button>
              <span aria-hidden className="absolute inset-x-0 -bottom-px h-0.5 overflow-hidden">
                {selected && (
                  <span
                    key={`${step.id}-bar`}
                    className="block h-full origin-left bg-primary motion-safe:animate-tour-progress motion-reduce:scale-x-100"
                    style={{ "--tour-duration": `${STEP_SECONDS}s`, animationPlayState: running ? "running" : "paused" } as CSSProperties}
                    onAnimationEnd={() => setActive((current) => (current + 1) % steps.length)}
                  />
                )}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="relative mt-6 h-[34rem] overflow-hidden rounded-2xl bg-card shadow-[0_40px_100px_-50px_rgb(22_33_43/0.45)] ring-1 ring-border sm:h-[31rem] lg:mt-8">
        {steps.map((step, i) => (
          <div
            key={step.id}
            // globals.css hides every `.tour-panel` without data-active (crossfade + blur): keep it on the active one.
            data-active={i === active ? "" : undefined}
            className={cn(
              "tour-panel absolute inset-0 transition-opacity duration-300",
              i === active ? "opacity-100" : "pointer-events-none opacity-0",
            )}
          >
            {step.panel}
          </div>
        ))}
      </div>
    </div>
  );
}
