"use client";

import * as React from "react";
import { useCurrentUser } from "@/features/auth/api/auth.queries";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSidebar } from "@/components/ui/sidebar";
import { PanelsTopLeft, ChevronRight, Menu } from "lucide-react";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";

const NAV_ITEMS: Array<{ title: string; url: string }> = [
  { title: "Головна", url: "/dashboard" },
  { title: "Direct", url: "/dashboard/direct" },
  { title: "Замовлення", url: "/dashboard/orders" },
  { title: "Виробництво", url: "/dashboard/production" },
  { title: "Товари", url: "/dashboard/products" },
  { title: "Склад", url: "/dashboard/inventory" },
  { title: "Клієнти", url: "/dashboard/customers" },
  { title: "Звіти", url: "/dashboard/reports" },
  { title: "Налаштування", url: "/dashboard/settings" },
];

export function DashboardHeader() {
  const { data: user } = useCurrentUser();
  const pathname = usePathname();
  const { toggleSidebar } = useSidebar();

  const activeBrand = user?.memberships?.[0];
  const brandName = activeBrand?.brandName ?? "Forma Studio";
  const userName = user?.email?.split("@")[0] ?? "Олена Коваль";
  const userInitials = userName
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const activeItem = NAV_ITEMS.find((item) => pathname === item.url);

  return (
    <header className="relative border-b border-[#e1e7e6] bg-white">
      {/* Desktop header */}
      <div className="hidden h-[69px] items-center justify-between px-6 md:flex md:px-8">
        <div className="flex items-center gap-3">
          <PanelsTopLeft className="size-[19px] shrink-0" />
          <span className="text-[14px] font-semibold text-foreground">
            {brandName}
          </span>
          <ChevronRight className="size-[16px] shrink-0 text-muted-foreground" />
          <span className="text-[14px] font-normal text-muted-foreground truncate">
            {activeItem?.title ?? "Головна"}
          </span>
        </div>

        <div className="flex items-center gap-4">
          <div className="hidden md:flex flex-col items-end gap-1">
            <span className="text-[13px] font-semibold text-foreground">
              {userName}
            </span>
            <span className="text-[12px] font-normal text-muted-foreground">
              {activeBrand?.role ?? "Власниця"}
            </span>
          </div>
          <Avatar className="h-[36px] w-[36px] rounded-[18px] bg-[#e2f5ed]">
            <AvatarImage />
            <AvatarFallback className="text-[#006e4e] text-[12px] font-semibold">
              {userInitials}
            </AvatarFallback>
          </Avatar>
        </div>
      </div>

      {/* Mobile header */}
      <div className="flex h-[55px] items-center justify-between px-4 md:hidden">
        <button
          type="button"
          onClick={toggleSidebar}
          className="size-[19px] shrink-0 text-muted-foreground"
          aria-label="Меню"
        >
          <Menu className="size-[19px]" />
        </button>
        <span className="text-[14px] font-semibold text-foreground">
          {brandName}
        </span>
        <Avatar className="h-[34px] w-[34px] rounded-[17px] bg-[#e2f5ed]">
          <AvatarImage />
          <AvatarFallback className="text-[#006e4e] text-[12px] font-semibold">
            {userInitials}
          </AvatarFallback>
        </Avatar>
      </div>
    </header>
  );
}
