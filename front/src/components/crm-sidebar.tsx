"use client";

import * as React from "react";
import { useCurrentUser, useLogout } from "@/features/auth/api/auth.queries";
import { selectActiveBrand } from "@/features/auth/lib/active-brand";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import {
  ChartNoAxesColumn,
  ChevronsUpDown,
  Columns3,
  ContactRound,
  House,
  Layers,
  LogOut,
  MessageCircle,
  Package,
  Settings2,
  Shirt,
  ShoppingBag,
} from "lucide-react";

type NavBadge = { label: string; tone: "danger" | "neutral" } | null;

const NAV_ITEMS: Array<{
  title: string;
  url: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: NavBadge;
}> = [
  { title: "Головна", url: "/dashboard", icon: House },
  { title: "Direct", url: "/dashboard/direct", icon: MessageCircle, badge: { label: "3", tone: "danger" } },
  { title: "Замовлення", url: "/dashboard/orders", icon: ShoppingBag },
  { title: "Виробництво", url: "/dashboard/production", icon: Columns3, badge: { label: "6", tone: "neutral" } },
  { title: "Товари", url: "/dashboard/products", icon: Shirt },
  { title: "Склад", url: "/dashboard/inventory", icon: Package },
  { title: "Клієнти", url: "/dashboard/customers", icon: ContactRound },
  { title: "Звіти", url: "/dashboard/reports", icon: ChartNoAxesColumn },
  { title: "Налаштування", url: "/dashboard/settings", icon: Settings2 },
];

const badgeToneClasses: Record<NonNullable<NavBadge>["tone"], string> = {
  danger: "bg-[#fff0f0] text-[#b5323f]",
  neutral: "bg-[#f0f4f4] text-[#526366]",
};

export function CRMSidebar() {
  const { data: user } = useCurrentUser();
  const { mutateAsync: logout, isPending: isLoggingOut } = useLogout();
  const router = useRouter();
  const pathname = usePathname();
  const [logoutFailed, setLogoutFailed] = React.useState(false);

  // Exact segment-boundary match: "/dashboard" must not mark
  // "/dashboard-2" active, and "/dashboard/settings" must not mark
  // "/dashboard/settings/team" active.
  const isActive = (url: string) =>
    pathname === url || pathname.startsWith(`${url}/`);

  const handleLogout = async () => {
    setLogoutFailed(false);
    try {
      // Await server revocation; private query data is cleared on
      // success by the mutation. Only then navigate.
      await logout();
      router.push("/auth/login");
    } catch {
      // Unconfirmed logout: keep private content hidden behind the
      // gate and offer retry instead of silently navigating away.
      setLogoutFailed(true);
    }
  };

  // Same explicit brand choice as the dashboard header, so the
  // displayed brand always agrees across the layout.
  const searchParams = useSearchParams();
  const activeBrandSelection = selectActiveBrand({
    memberships: user?.memberships,
    preferredBrandId: searchParams.get("brand"),
  });
  const activeBrand =
    activeBrandSelection.kind === "selected"
      ? activeBrandSelection.membership
      : undefined;
  const brandName = activeBrand?.brandName ?? "BrandFlow";

  return (
    <SidebarProvider className="w-auto flex-none">
      <Sidebar className="w-[14.5rem] border-r border-[#e1e7e6] bg-[#f7f9f9]">
        <SidebarContent>
          <SidebarHeader className="px-4 pt-[18px]">
            <div className="flex items-center gap-2.5">
              <div className="flex size-[34px] items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
                <Layers className="size-5" />
              </div>
              <span className="text-[20px] font-bold leading-[30px] text-foreground">
                BrandFlow
              </span>
              <SidebarTrigger className="ml-auto" />
            </div>
          </SidebarHeader>

          <div className="mx-4 mt-[18px] h-px bg-[#e1e7e6]" />

          <SidebarMenu className="mt-7 px-3.5">
            <p className="px-1 pb-3 text-[11px] font-semibold tracking-wide text-[#526366]">
              РОБОЧИЙ ПРОСТІР
            </p>
            <SidebarGroup className="gap-1 p-0">
              {NAV_ITEMS.map((item) => {
                const active = isActive(item.url);
                return (
                  <SidebarMenuItem key={item.title}>
                    <Link
                      className={`flex h-[42px] items-center gap-3 rounded-lg px-3 transition-colors ${
                        active
                          ? "bg-[#e2f5ed] font-semibold text-[#006e4e]"
                          : "font-medium text-[#526366] hover:bg-[#e1e7e6]/60"
                      }`}
                      href={item.url}
                      aria-current={active ? "page" : undefined}
                    >
                      <item.icon className="size-[19px] shrink-0" />
                      <span className="truncate text-sm">{item.title}</span>
                      {item.badge && (
                        <span
                          className={`ml-auto flex h-[22px] min-w-6 items-center justify-center rounded-md px-1 text-xs font-semibold ${badgeToneClasses[item.badge.tone]}`}
                        >
                          {item.badge.label}
                        </span>
                      )}
                    </Link>
                  </SidebarMenuItem>
                );
              })}
            </SidebarGroup>
          </SidebarMenu>

          <div className="mx-4 mt-5 h-px bg-[#e1e7e6]" />

          <SidebarGroup className="mt-3 px-3.5">
            <SidebarMenuItem className="list-none">
              <button
                onClick={handleLogout}
                disabled={isLoggingOut}
                className="flex h-[42px] w-full items-center gap-3 rounded-lg px-3 font-medium text-[#b5323f] transition-colors hover:bg-[#fff0f0]"
              >
                <LogOut className="size-[19px] shrink-0" />
                {isLoggingOut ? "Вихід…" : "Вийти"}
              </button>
              {logoutFailed && (
                <p className="mt-2 px-3 text-[12px] leading-[17px] text-[#b5323f]">
                  Не вдалося завершити сеанс на сервері. Спробуйте ще раз.
                </p>
              )}
            </SidebarMenuItem>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="px-3.5 pb-4">
          <div className="mx-1 mb-4 h-px bg-[#e1e7e6]" />
          <button
            type="button"
            className="flex w-full items-center gap-3 rounded-lg px-1 py-1.5 text-left transition-colors hover:bg-[#e1e7e6]/60"
            aria-label="Змінити бренд"
          >
            <div className="flex size-9 shrink-0 items-center justify-center rounded-[9px] bg-[#17282a] text-sm font-semibold text-white">
              {brandName?.[0]?.toUpperCase() ?? "?"}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-foreground">
                {brandName}
              </p>
              <p className="truncate text-xs text-[#526366]">Змінити бренд</p>
            </div>
            <ChevronsUpDown className="size-4 shrink-0 text-[#526366]" />
          </button>
        </SidebarFooter>
      </Sidebar>
    </SidebarProvider>
  );
}
