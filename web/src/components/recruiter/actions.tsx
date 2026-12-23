"use client";

import { useState } from "react";
import { CheckIcon, ChevronDownIcon, CopyIcon, DownloadIcon, FileJsonIcon, FileSpreadsheetIcon, FileTextIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { removeSession } from "@/app/actions/sessions";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function CopyButton({
  value,
  label = "Copier",
  size = "default",
  variant = "outline",
  onCopied,
}: {
  value: string;
  label?: string;
  size?: React.ComponentProps<typeof Button>["size"];
  variant?: React.ComponentProps<typeof Button>["variant"];
  onCopied?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          toast.success("Lien copié");
          onCopied?.();
          setTimeout(() => setCopied(false), 2000);
        } catch {
          toast.error("Copie impossible : sélectionnez le lien à la main.");
        }
      }}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
      {copied ? "Copié" : label}
    </Button>
  );
}

/** Download the interview as PDF (lecture), CSV (Excel) or JSON. */
export function ExportSessionMenu({ sessionId }: { sessionId: string }) {
  const href = (format: "pdf" | "csv" | "json") => `/api/recruiter/sessions/${sessionId}/export?format=${format}`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline">
          <DownloadIcon /> Exporter <ChevronDownIcon className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuItem asChild>
          <a href={href("pdf")} download>
            <FileTextIcon /> PDF — compte rendu lisible
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={href("csv")} download>
            <FileSpreadsheetIcon /> Excel (CSV) — tableau
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={href("json")} download>
            <FileJsonIcon /> JSON — données brutes
          </a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Deletes an interview with everything it holds, after confirmation. */
export function DeleteSessionButton({ id, label }: { id: string; label: string }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="destructive">
          <Trash2Icon /> Supprimer
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Supprimer l’entretien de {label} ?</AlertDialogTitle>
          <AlertDialogDescription>
            La vidéo, la transcription, l’analyse et le compte rendu seront effacés définitivement. Le lien d’entretien ne fonctionnera plus.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Annuler</AlertDialogCancel>
          <form action={removeSession}>
            <input type="hidden" name="id" value={id} />
            <AlertDialogAction type="submit" className="w-full bg-destructive text-destructive-foreground hover:bg-destructive/85">
              Supprimer
            </AlertDialogAction>
          </form>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
