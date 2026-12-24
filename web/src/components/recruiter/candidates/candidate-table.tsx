"use client";

import { useDeferredValue, useState } from "react";
import Link from "next/link";
import { SearchIcon } from "lucide-react";
import { IncompleteBadge } from "@/components/recruiter/candidates/badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { matchesSearch } from "@/lib/ats/board";
import type { CandidateView } from "@/lib/ats/views";
import { formatShortDate } from "@/lib/format";

const PAGE = 100;

/** Every candidate of the agency, with a search that answers as you type. */
export function CandidateTable({ candidates }: { candidates: (CandidateView & { hasCv: boolean; jobs: string[] })[] }) {
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const applied = useDeferredValue(search);
  const found = candidates.filter((candidate) => matchesSearch(candidate, applied));
  return (
    <div className="space-y-4">
      <div className="relative max-w-sm">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setLimit(PAGE);
          }}
          placeholder="Nom ou e-mail"
          aria-label="Rechercher un candidat par nom ou e-mail"
          className="bg-card pl-8 pointer-coarse:h-10"
        />
      </div>
      <p role="status" className="sr-only">
        {applied && `${found.length} candidat${found.length > 1 ? "s" : ""} trouvé${found.length > 1 ? "s" : ""}`}
      </p>
      <Card className="py-0">
        <CardContent className="px-2">
          {found.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Candidat</TableHead>
                  <TableHead className="hidden md:table-cell">Postes</TableHead>
                  <TableHead className="hidden sm:table-cell">CV</TableHead>
                  <TableHead className="hidden sm:table-cell">Dernier contact</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {found.slice(0, limit).map((candidate) => (
                  <TableRow key={candidate.id}>
                    <TableCell className="max-w-0 whitespace-normal md:w-2/5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <Link
                          href={`/recruiter/candidates/${candidate.id}`}
                          prefetch={false}
                          className="max-w-full truncate font-medium hover:underline"
                        >
                          {candidate.label}
                        </Link>
                        {!candidate.email && <IncompleteBadge />}
                      </div>
                      {candidate.email && candidate.email !== candidate.label && (
                        <span className="block truncate text-xs text-muted-foreground">{candidate.email}</span>
                      )}
                      {candidate.jobs.length > 0 && (
                        <span className="block truncate text-xs text-muted-foreground md:hidden">
                          {candidate.jobs.join(", ")}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="hidden max-w-64 truncate text-muted-foreground md:table-cell">
                      {candidate.jobs.join(", ") || "—"}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {candidate.hasCv ? "Oui" : <Badge className="bg-muted text-muted-foreground">Sans CV</Badge>}
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">
                      {formatShortDate(candidate.lastContactAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="py-10 text-center text-sm text-muted-foreground">Aucun candidat ne correspond à « {applied} ».</p>
          )}
        </CardContent>
      </Card>
      {found.length > limit && (
        <div className="text-center">
          <Button type="button" variant="outline" onClick={() => setLimit(limit + PAGE)}>
            Afficher la suite ({found.length - limit})
          </Button>
        </div>
      )}
    </div>
  );
}
