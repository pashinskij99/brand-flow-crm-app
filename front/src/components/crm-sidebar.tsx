"use client";

import * as React from "react";
import { useCurrentUser } from "@/features/auth/api/auth.queries";
import { useLogout } from "@/features/auth/api/auth.queries";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenuItem,
  SidebarMenu,
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
  PackageCheck,
  Settings,
  LogOut,
  Menu,
} from "lucide-react";
import { Button } from "@/components/ui/button";

const NAV_ITEMS = [
  {
    title: "Dashboard",
    url: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    title: "Products",
    url: "/dashboard/products",
    icon: Package,
  },
  {
    title: "Orders",
    url: "/dashboard/orders",
    icon: ShoppingCart,
  },
  {
    title: "Customers",
    url: "/dashboard/customers",
    icon: Users,
  },
  {
    title: "Inventory",
    url: "/dashboard/inventory",
    icon: PackageCheck,
  },
  {
    title: "Team",
    url: "/dashboard/settings/team",
    icon: Users,
  },
  {
    title: "Settings",
    url: "/dashboard/settings",
    icon: Settings,
  },
];

export function CRMSidebar() {
  const { data: user } = useCurrentUser();
  const { mutate: logout, isPending: isLoggingOut } = useLogout();
  const router = useRouter();
  const pathname = usePathname();

  // Exact segment-boundary match: "/dashboard" must not mark
  // "/dashboard-2" active, and "/dashboard/settings" must not mark
  // "/dashboard/settings/team" active.
  const isActive = (url: string) =>
    pathname === url || pathname.startsWith(`${url}/`);

  const handleLogout = async () => {
    try {
      await logout();
      router.push("/auth/login");
    } catch {
      router.push("/auth/login");
    }
  };

  return (
    <SidebarProvider className="w-auto flex-none">
      <Sidebar className="w-[16rem]">
        <SidebarContent>
          <SidebarHeader className="px-4">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-sm font-medium">
                BF
              </div>
              <span className="font-semibold text-foreground">BrandFlow</span>
            </div>
          </SidebarHeader>
          <SidebarSeparator className="mx-4" />
          <SidebarMenu>
            <SidebarGroup>
              {NAV_ITEMS.map((item) => {
                const active = isActive(item.url);
                return (
                  <SidebarMenuItem key={item.title}>
                    <Link
                      className={`flex items-center gap-3 rounded-md px-2 py-1.5 ${
                        active
                          ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                          : "text-sidebar-foreground hover:bg-sidebar-accent/50"
                      }`}
                      href={item.url}
                      aria-current={active ? "page" : undefined}
                    >
                      <item.icon className="h-4 w-4" />
                      {item.title}
                    </Link>
                  </SidebarMenuItem>
                );
              })}
            </SidebarGroup>
          </SidebarMenu>
          <SidebarSeparator className="mx-4" />
          <SidebarGroup>
            <SidebarMenuItem>
              <button
                onClick={handleLogout}
                disabled={isLoggingOut}
                className="flex items-center gap-3 text-destructive"
              >
                <LogOut className="h-4 w-4" />
                {isLoggingOut ? "Signing out..." : "Sign out"}
              </button>
            </SidebarMenuItem>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter className="px-4">
          <div className="flex items-center gap-3 px-2 py-2 rounded-lg border-[var(--border)] bg-muted/50">
            <div className="h-8 w-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-sm font-medium">
              {user?.email?.[0]?.toUpperCase() ?? "?"}
            </div>
            <div className="flex flex-col">
              <p className="text-sm font-medium text-foreground truncate">
                {user?.email ?? "User"}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {user?.role ?? "User"}
              </p>
            </div>
          </div>
        </SidebarFooter>
        <SidebarTrigger className="left-4 top-4 z-20">
          <Button variant="ghost" size="icon">
            <Menu className="h-4 w-4" />
          </Button>
        </SidebarTrigger>
      </Sidebar>
    </SidebarProvider>
  );
}
