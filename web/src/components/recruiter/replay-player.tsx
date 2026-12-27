"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { flushSync } from "react-dom";
import { MaximizeIcon, PauseIcon, PlayIcon, Volume2Icon, VolumeXIcon } from "lucide-react";
import type { InterviewRecording } from "@/lib/db/types";
import { formatClock } from "@/lib/format";
import type { Moment } from "@/lib/recording/moments";
import { cn } from "@/lib/utils";

export type ReplayHandle = { play: (moment: Moment) => void };
export type Marker = Moment & { label: string };

const CONTROL =
  "grid size-9 shrink-0 place-items-center rounded-full text-white outline-none transition-colors hover:bg-white/15 focus-visible:ring-3 focus-visible:ring-white/60 [&>svg]:size-4";

/** Plays the videos of one attempt, with a marker for each key moment. Offers no download. */
export function ReplayPlayer({
  ref,
  videos,
  markers,
}: {
  ref: Ref<ReplayHandle>;
  videos: InterviewRecording[];
  markers: Marker[];
}) {
  const pathname = usePathname();
  const frame = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const openedAt = useRef(pathname);
  /** Position to reach once the video knows its length. */
  const wanted = useRef<number | null>(null);
  const [currentId, setCurrentId] = useState(videos[0].id);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [volume, setVolume] = useState(1);
  const [rate, setRate] = useState(1);
  const [broken, setBroken] = useState(false);

  const holdVideo = useCallback((node: HTMLVideoElement | null) => {
    // React clears the ref before the effect cleanup, and a detached video can keep playing.
    if (!node) video.current?.pause();
    video.current = node;
  }, []);

  useEffect(() => {
    const stop = () => video.current?.pause();
    const onHide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", stop);
    // Next can keep this page mounted but hidden after a client navigation.
    const observer = new IntersectionObserver(([entry]) => {
      if (entry && !entry.isIntersecting) stop();
    });
    if (frame.current) observer.observe(frame.current);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", stop);
      observer.disconnect();
      stop();
    };
  }, []);

  useEffect(() => {
    if (pathname !== openedAt.current) video.current?.pause();
  }, [pathname]);

  const current = videos.find((v) => v.id === currentId) ?? videos[0];
  const duration = Math.max(current.duration_seconds ?? 0, 0.1);
  const own = markers.filter((m) => m.recordingId === current.id);

  const start = () => void video.current?.play().catch(() => undefined);

  const seek = (seconds: number) => {
    setPosition(seconds);
    if (video.current && video.current.readyState >= HTMLMediaElement.HAVE_METADATA) video.current.currentTime = seconds;
    else wanted.current = seconds;
  };

  const show = (id: string) => {
    if (id === current.id) return;
    // The new source must be there before play(), which iPhone allows only inside the click.
    flushSync(() => {
      setCurrentId(id);
      setPosition(0);
      setBroken(false);
    });
  };

  const play = (moment: Moment) => {
    show(moment.recordingId);
    seek(moment.seconds);
    start();
    frame.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  useImperativeHandle(ref, () => ({ play }));

  const changeVolume = (next: number) => {
    setVolume(next);
    if (video.current) video.current.volume = next;
  };

  const fullScreen = () => {
    const player = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (frame.current?.requestFullscreen) void frame.current.requestFullscreen().catch(() => undefined);
    else player?.webkitEnterFullscreen?.();
  };

  return (
    <div className="space-y-3">
      {videos.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Parties de la vidéo">
          {videos.map((v, i) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={v.id === current.id}
              onClick={() => show(v.id)}
              className={cn(
                "rounded-full px-3 py-1 text-sm outline-none ring-1 ring-border transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                v.id === current.id ? "bg-accent font-medium text-accent-foreground" : "hover:bg-muted",
              )}
            >
              Partie {i + 1}
            </button>
          ))}
        </div>
      )}
      <div ref={frame} className="flex flex-col overflow-hidden rounded-xl bg-black">
        <video
          key={current.id}
          ref={holdVideo}
          src={`/api/recruiter/recordings/${current.id}/video`}
          preload="metadata"
          playsInline
          disablePictureInPicture
          controlsList="nodownload"
          onContextMenu={(e) => e.preventDefault()}
          onClick={() => (playing ? video.current?.pause() : start())}
          onLoadedMetadata={(e) => {
            e.currentTarget.volume = volume;
            e.currentTarget.playbackRate = rate;
            if (wanted.current !== null) e.currentTarget.currentTime = wanted.current;
            wanted.current = null;
          }}
          onTimeUpdate={(e) => wanted.current === null && setPosition(e.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => setBroken(true)}
          className="aspect-video min-h-0 w-full flex-1 object-contain"
          aria-label="Vidéo de l’entretien"
        />
        <div className="space-y-1 px-3 pb-2 pt-3 text-white">
          <div className="relative">
            <input
              type="range"
              min={0}
              max={duration}
              step={0.1}
              value={Math.min(position, duration)}
              onChange={(e) => seek(Number(e.target.value))}
              aria-label="Progression"
              aria-valuetext={`${formatClock(position)} sur ${formatClock(duration)}`}
              className="block h-4 w-full cursor-pointer accent-primary"
            />
            {own.length > 0 && (
              <ul className="relative mx-2 h-5" aria-label="Moments clés">
                {own.map((m, i) => (
                  <li key={i} className="absolute top-0 -translate-x-1/2" style={{ left: `${Math.min(100, (m.seconds / duration) * 100)}%` }}>
                    <button
                      type="button"
                      onClick={() => play(m)}
                      title={`${m.label} (${formatClock(m.seconds)})`}
                      aria-label={`${m.label}, ${formatClock(m.seconds)}`}
                      className="grid size-5 place-items-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-white/60"
                    >
                      <span aria-hidden className="size-2.5 rounded-full bg-primary ring-2 ring-white/80" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button type="button" className={CONTROL} onClick={() => (playing ? video.current?.pause() : start())} aria-label={playing ? "Pause" : "Lecture"}>
              {playing ? <PauseIcon /> : <PlayIcon />}
            </button>
            <span className="px-1 font-mono text-xs tabular-nums">
              {formatClock(position)} / {formatClock(duration)}
            </span>
            <button
              type="button"
              aria-pressed={rate === 2}
              aria-label={rate === 2 ? "Revenir à la vitesse normale" : "Lire deux fois plus vite"}
              onClick={() => {
                const next = rate === 2 ? 1 : 2;
                setRate(next);
                if (video.current) video.current.playbackRate = next;
              }}
              className={cn(
                "ml-1 h-7 rounded-full px-2 text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-white/60",
                rate === 2 ? "bg-white text-black" : "text-white hover:bg-white/15",
              )}
            >
              ×2
            </button>
            <button type="button" className={cn(CONTROL, "ml-auto")} onClick={() => changeVolume(volume ? 0 : 1)} aria-label={volume ? "Couper le son" : "Remettre le son"}>
              {volume ? <Volume2Icon /> : <VolumeXIcon />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => changeVolume(Number(e.target.value))}
              aria-label="Volume"
              className="hidden w-20 cursor-pointer accent-primary sm:block"
            />
            <button type="button" className={CONTROL} onClick={fullScreen} aria-label="Plein écran">
              <MaximizeIcon />
            </button>
          </div>
        </div>
      </div>
      {broken && (
        <p role="alert" className="text-sm text-destructive">
          La vidéo ne se charge pas. Actualisez la page, puis réessayez.
        </p>
      )}
    </div>
  );
}
