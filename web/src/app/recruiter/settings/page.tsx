import { Suspense } from "react";
import { DatabaseIcon, ScanFaceIcon, WavesIcon } from "lucide-react";
import { logout } from "@/app/actions/auth";
import { PageBody, PageHeader, PageIntro, PageSkeleton } from "@/components/recruiter/page-header";
import { AgencyForm, InterviewerForm } from "@/components/recruiter/settings-forms";
import { TeamSettings } from "@/components/recruiter/team-settings";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { canInviteTeam, canManageAgency } from "@/lib/auth/permissions";
import { requireRecruiter } from "@/lib/auth/dal";
import { getAgency, listAgencyInvites, listAgencyRecruiters, usingPostgres, usingSupabase } from "@/lib/db";
import { env } from "@/lib/env";
import { checkTavusQuota } from "@/lib/tavus/quota";

export const metadata = { title: "Réglages" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader crumbs={[{ label: "Réglages" }]} />
      <PageBody className="max-w-4xl">
        <PageIntro title="Réglages" description="Intervieweur, équipe, agence et services. Le branding a son propre onglet." />
        <Suspense fallback={<PageSkeleton />}>
          <Settings />
        </Suspense>
      </PageBody>
    </>
  );
}

async function Settings() {
  const recruiter = await requireRecruiter();
  const agency = await getAgency(recruiter.agency.id);
  if (!agency) return null;
  const owner = canManageAgency(recruiter.role);
  const [members, invites] = await Promise.all([
    listAgencyRecruiters(recruiter.agency.id),
    owner ? listAgencyInvites(recruiter.agency.id) : Promise.resolve([]),
  ]);

  const visioConfigured = Boolean(env.tavusExperimental() && env.tavusApiKey());
  const tavusQuota = visioConfigured ? await checkTavusQuota() : null;
  const visioReady = Boolean(tavusQuota?.ok);
  const postgres = usingPostgres();
  const supabase = usingSupabase();

  const services = [
    {
      icon: ScanFaceIcon,
      name: "Intervieweur vidéo",
      detail: !visioConfigured
        ? "Service visio non configuré sur ce serveur."
        : tavusQuota?.reason === "quota_exhausted"
          ? "Compte Tavus sans minutes restantes : les entretiens basculent en audio de secours (pas le visage / voix des réglages)."
          : "Pipeline conversationnel intégré : écoute, raisonnement et lip-sync sur le même flux WebRTC.",
      status: !visioConfigured
        ? "Non configuré"
        : tavusQuota?.reason === "quota_exhausted"
          ? "Minutes épuisées"
          : visioReady
            ? "Actif"
            : "Erreur",
      ok: visioReady,
    },
    {
      icon: WavesIcon,
      name: "Performance temps réel",
      detail: visioReady
        ? "Latence tour de parole typiquement sub-seconde · rendu visage ~1080p · français forcé · cap d’essai 10 min / session."
        : "Indisponible tant que la visio n’est pas branchée.",
      status: visioReady ? "Nominal" : "—",
      ok: visioReady,
    },
    {
      icon: DatabaseIcon,
      name: "Données",
      detail: postgres
        ? "PostgreSQL privé (Dokploy) : authentification et données hébergées sur votre serveur."
        : supabase
          ? "Supabase Cloud (legacy) : encore actif pendant la migration."
          : env.persistMockDb()
            ? "Base de démonstration locale (fichier web/.data/store.json)."
            : "Base de démonstration en mémoire : elle repart de zéro à chaque redémarrage.",
      status: postgres ? "PostgreSQL privé" : supabase ? "Supabase" : "Démonstration",
      ok: postgres || supabase,
    },
  ];

  return (
    <div className="space-y-6">
      {owner && tavusQuota?.reason === "quota_exhausted" && (
        <Alert variant="destructive">
          <AlertTitle>Minutes Tavus épuisées</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>
              Le câblage poste → prompts → visage des réglages est en place, mais Tavus refuse les
              conversations (402 quota). Sans minutes : pas de visio, et la voix n’est pas celle du
              visage choisi.
            </p>
            <p>
              <a
                href="https://platform.tavus.io/"
                target="_blank"
                rel="noreferrer"
                className="font-medium underline underline-offset-2"
              >
                Recharger des minutes sur platform.tavus.io (Billing)
              </a>
              , puis relancez un entretien.
            </p>
          </AlertDescription>
        </Alert>
      )}

      {owner && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Intervieweur</CardTitle>
            <CardDescription>
              Visage unique pour vos candidats : prénom et voix sont liés au visage choisi.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <InterviewerForm
              settings={agency.interviewer}
              avatarService={visioConfigured ? "live" : "off"}
            />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Équipe</CardTitle>
          <CardDescription>
            Owner : tout gérer. Member : envoyer des entretiens. Le créateur de l’espace (admin)
            peut changer le rôle de tout le monde.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TeamSettings
            members={members}
            invites={invites}
            canInvite={canInviteTeam(recruiter.role)}
          />
        </CardContent>
      </Card>

      {owner && (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Agence</CardTitle>
            </CardHeader>
            <CardContent>
              <AgencyForm name={agency.name} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Services connectés</CardTitle>
              <CardDescription>
                Configurés côté serveur. Les clés ne quittent jamais le serveur.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="divide-y">
                {services.map((service) => (
                  <li key={service.name} className="flex items-start gap-4 py-3">
                    <service.icon className="mt-0.5 size-5 shrink-0 text-primary" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{service.name}</p>
                      <p className="text-sm text-muted-foreground">{service.detail}</p>
                    </div>
                    <Badge variant={service.ok ? "default" : "secondary"}>{service.status}</Badge>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Compte</CardTitle>
          <CardDescription>
            {recruiter.full_name} · {recruiter.email} · {recruiter.role === "owner" ? "Owner" : "Member"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={logout}>
            <Button type="submit" variant="outline">
              Se déconnecter
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
