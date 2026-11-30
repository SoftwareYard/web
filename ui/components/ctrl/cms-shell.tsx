"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { LayoutDashboard, Users, Briefcase, FileText, LogOut, ShieldCheck, Receipt, Package, Store, Wallet, CalendarDays, Building2, Coins, BookOpen, UserSearch, ScrollText, FileOutput } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { AuthGuard } from "./auth-guard";
import {
  SidebarProvider,
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarFooter,
  SidebarInset,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";

export function CmsShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { admin, logout } = useAuth();

  const navItems = [
    { title: "Dashboard", href: "/ctrl", icon: LayoutDashboard },
    { title: "Team", href: "/ctrl/team", icon: Users },
    { title: "Clients", href: "/ctrl/clients", icon: Building2 },
    { title: "Case Studies", href: "/ctrl/case-studies", icon: BookOpen },
    { title: "Jobs", href: "/ctrl/jobs", icon: Briefcase },
    { title: "Job Applications", href: "/ctrl/applications", icon: FileText },
    { title: "Candidates", href: "/ctrl/candidates", icon: UserSearch },
    { title: "Invoices", href: "/ctrl/invoices", icon: Receipt },
    { title: "Expenses", href: "/ctrl/expenses", icon: Coins },
    { title: "Receipts", href: "/ctrl/receipts", icon: ScrollText },
    { title: "Assets", href: "/ctrl/assets", icon: Package },
    { title: "Stores", href: "/ctrl/stores", icon: Store },
    { title: "Time Off", href: "/ctrl/time-off", icon: CalendarDays },
    ...(admin?.role === "SuperAdmin"
      ? [
          { title: "Issued Invoices", href: "/ctrl/issued-invoices", icon: FileOutput },
          { title: "Salaries", href: "/ctrl/salaries", icon: Wallet },
          { title: "Admins", href: "/ctrl/admins", icon: ShieldCheck },
        ]
      : []),
  ];

  return (
    <AuthGuard>
      <SidebarProvider>
        <Sidebar>
          <SidebarHeader className="p-4">
            <Link href="/ctrl">
              <Image src="/logo-black@2x.png" alt="SY Control" width={120} height={40} />
            </Link>
            <p className="text-xs text-muted-foreground">
              Logged in as {admin?.name}
            </p>
          </SidebarHeader>
          <Separator />
          <SidebarContent className="p-2">
            <SidebarMenu>
              {navItems.map((item) => (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton
                    asChild
                    isActive={pathname === item.href}
                  >
                    <Link href={item.href}>
                      <item.icon className="w-4 h-4" />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarContent>
          <SidebarFooter className="p-4">
            <Button
              variant="ghost"
              className="w-full justify-start gap-2"
              onClick={async () => {
                await logout();
                window.location.href = "/ctrl/login";
              }}
            >
              <LogOut className="w-4 h-4" />
              Logout
            </Button>
          </SidebarFooter>
        </Sidebar>
        <SidebarInset>
          <header className="flex h-14 items-center gap-4 border-b px-6">
            <SidebarTrigger />
          </header>
          <main className="flex-1 p-6">{children}</main>
        </SidebarInset>
      </SidebarProvider>
    </AuthGuard>
  );
}
