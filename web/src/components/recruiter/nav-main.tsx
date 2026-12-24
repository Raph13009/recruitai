"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BriefcaseIcon, FlaskConicalIcon, LayoutDashboardIcon, MessagesSquareIcon, PaletteIcon, Settings2Icon, UsersIcon } from "lucide-react";
import {
  SidebarGroup, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar";

const ITEMS = [
  { href: "/recruiter", label: "Tableau de bord", icon: LayoutDashboardIcon, exact: true },
  { href: "/recruiter/jobs", label: "Postes", icon: BriefcaseIcon },
  { href: "/recruiter/candidates", label: "Candidats", icon: UsersIcon, needsCandidates: true },
  { href: "/recruiter/sessions", label: "Entretiens", icon: MessagesSquareIcon },
  { href: "/recruiter/branding", label: "Branding", icon: PaletteIcon },
  { href: "/recruiter/settings", label: "Réglages", icon: Settings2Icon },
  { href: "/recruiter/lab", label: "Lab", icon: FlaskConicalIcon, ownerOnly: true },
];

/** `candidates`: false when the database does not support them. */
export function NavMain({ isOwner = false, candidates }: { isOwner?: boolean; candidates: boolean }) {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();
  const items = ITEMS.filter((item) => (!item.ownerOnly || isOwner) && (!item.needsCandidates || candidates));

  return (
    <SidebarGroup>
      <SidebarGroupLabel>Recrutement</SidebarGroupLabel>
      <SidebarMenu>
        {items.map((item) => {
          const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
          return (
            <SidebarMenuItem key={item.href}>
              <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => isMobile && setOpenMobile(false)}
                >
                  <item.icon />
                  <span>{item.label}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </SidebarGroup>
  );
}
