"use client";

import { useRef, useState } from "react";
import { PlusIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MAX_KEY_POINT_LENGTH, MAX_KEY_POINTS } from "@/lib/job-limits";

/** Editable list of the subjects that the interviewer must ask about, sent as `key_points`. */
export function KeyPointsField({ initial, error }: { initial: string[]; error?: string }) {
  const nextId = useRef(initial.length);
  const [points, setPoints] = useState(() => initial.map((text, id) => ({ id, text })));
  const [added, setAdded] = useState<number | null>(null);
  const full = points.length >= MAX_KEY_POINTS;

  const add = () => {
    if (full) return;
    const id = nextId.current++;
    setPoints([...points, { id, text: "" }]);
    setAdded(id);
  };

  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {points.map((point, i) => (
          <li key={point.id} className="flex items-center gap-2">
            <Input
              name="key_points"
              value={point.text}
              maxLength={MAX_KEY_POINT_LENGTH}
              autoFocus={point.id === added}
              aria-label={`Point clé ${i + 1}`}
              placeholder="Permis B, travail de nuit, logiciel…"
              onChange={(event) =>
                setPoints(points.map((p) => (p.id === point.id ? { ...p, text: event.target.value } : p)))
              }
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault(); // Enter goes to the next line. It does not send the form.
                add();
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Retirer ${point.text || `le point ${i + 1}`}`}
              onClick={() => setPoints(points.filter((p) => p.id !== point.id))}
              className="shrink-0 text-muted-foreground"
            >
              <XIcon />
            </Button>
          </li>
        ))}
      </ul>
      {error && <FieldError>{error}</FieldError>}
      <div className="flex items-center gap-3">
        <Button type="button" variant="outline" size="sm" onClick={add} disabled={full}>
          <PlusIcon /> Ajouter un point
        </Button>
        <span className="text-xs text-muted-foreground">
          {points.length} sur {MAX_KEY_POINTS}
        </span>
      </div>
    </div>
  );
}
