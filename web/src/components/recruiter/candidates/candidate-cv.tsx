import { FileTextIcon } from "lucide-react";
import { AddCv } from "@/components/recruiter/candidates/add-cv";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { CandidateFile } from "@/lib/ats/views";
import { formatShortDate } from "@/lib/format";

/** The latest CV: the file, and what was read in it, kept short enough to scan. */
export function CandidateCv({ candidateId, cv }: { candidateId: string; cv: CandidateFile["cv"] }) {
  if (!cv) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">CV</CardTitle>
          <CardDescription>Aucun CV. PDF uniquement, 4 Mo au maximum.</CardDescription>
          <CardAction>
            <AddCv candidateId={candidateId} />
          </CardAction>
        </CardHeader>
      </Card>
    );
  }
  const { experiences, education, skills, languages } = cv.profile;
  const empty = !experiences.length && !education.length && !skills.length && !languages.length;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">CV</CardTitle>
        <CardDescription className="[overflow-wrap:anywhere]">
          {cv.filename}, ajouté le {formatShortDate(cv.addedAt)}
        </CardDescription>
        <CardAction className="flex flex-wrap justify-end gap-2">
          {cv.hasFile && (
            <Button asChild variant="outline" size="sm">
              <a href={`/api/recruiter/candidates/${candidateId}/cv`} target="_blank" rel="noreferrer">
                <FileTextIcon /> Ouvrir
              </a>
            </Button>
          )}
          <AddCv candidateId={candidateId} />
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-5 text-sm [overflow-wrap:anywhere]">
        {empty && <p className="text-muted-foreground">Aucune information n’a pu être lue dans ce CV.</p>}
        {experiences.length > 0 && (
          <Part title="Expériences">
            <ul className="divide-y">
              {experiences.map((item, i) => (
                <li key={i} className="py-2.5 first:pt-0">
                  <p className="font-medium">{item.title}</p>
                  <p className="text-muted-foreground">{[item.company, item.period].filter(Boolean).join(" · ")}</p>
                  {item.description && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-muted-foreground">Détail</summary>
                      <p className="mt-1 leading-relaxed">{item.description}</p>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </Part>
        )}
        {education.length > 0 && (
          <Part title="Formation">
            <ul className="space-y-2">
              {education.map((item, i) => (
                <li key={i}>
                  <p className="font-medium">{item.title}</p>
                  <p className="text-muted-foreground">{[item.school, item.year].filter(Boolean).join(" · ")}</p>
                </li>
              ))}
            </ul>
          </Part>
        )}
        {skills.length > 0 && (
          <Part title="Compétences">
            <Chips items={skills} />
          </Part>
        )}
        {languages.length > 0 && (
          <Part title="Langues">
            <Chips items={languages} />
          </Part>
        )}
      </CardContent>
    </Card>
  );
}

function Chips({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item, i) => (
        <li key={i}>
          <Badge variant="outline" className="h-auto max-w-full whitespace-normal py-1 text-left">
            {item}
          </Badge>
        </li>
      ))}
    </ul>
  );
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-1.5 font-semibold">{title}</h3>
      {children}
    </section>
  );
}
