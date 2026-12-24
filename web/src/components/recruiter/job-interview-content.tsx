"use client";

import { BookOpenIcon } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { markdownToPlainText } from "@/lib/prompt-packs/plain-text";
import type { PackSectionSnapshot } from "@/lib/prompt-packs/sections";

type Props = {
  openingLine: string;
  sections: PackSectionSnapshot[];
};

/** Read-only client view of the 8 interview topics (+ opening), as plain text. */
export function JobInterviewContentButton({ openingLine, sections }: Props) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="w-full">
          <BookOpenIcon />
          Voir le contenu de l’entretien
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[85vh] max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="border-b px-6 py-4 text-left">
          <DialogTitle>Contenu de l’entretien</DialogTitle>
          <DialogDescription>
            Les thèmes abordés par l’intervieweur IA, dans l’ordre. Lecture seule.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          <Accordion type="multiple" defaultValue={["opening", "job_context"]} className="w-full">
            <AccordionItem value="opening">
              <AccordionTrigger className="text-left hover:no-underline">
                <span className="font-medium">Ouverture, par exemple pour Monsieur Dupont</span>
              </AccordionTrigger>
              <AccordionContent>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                  {markdownToPlainText(openingLine)}
                </p>
              </AccordionContent>
            </AccordionItem>
            {sections.filter((section) => section.body).map((section) => (
              <AccordionItem key={section.key} value={section.key}>
                <AccordionTrigger className="text-left hover:no-underline">
                  <span className="flex flex-col items-start gap-0.5">
                    <span className="font-medium">{section.label}</span>
                    <span className="text-xs font-normal text-muted-foreground">{section.description}</span>
                  </span>
                </AccordionTrigger>
                <AccordionContent>
                  <div className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                    {markdownToPlainText(section.body)}
                  </div>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </DialogContent>
    </Dialog>
  );
}
