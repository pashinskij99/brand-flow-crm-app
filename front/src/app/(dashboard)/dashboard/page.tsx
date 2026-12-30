"use client";

import { useCurrentUser } from "@/features/auth/api/auth.queries";
import { NoBrandEmptyState } from "@/features/onboarding";
import { Button } from "@/components/ui/button";
import {
  Plus,
  ArrowRight,
  ChevronRight,
  ShoppingBag,
  Wallet,
  MessageCircle,
  TrendingUp,
  Truck,
  Clock,
  Package,
} from "lucide-react";

const METRICS = [
  { label: "Замовлення", value: "12", icon: ShoppingBag },
  { label: "Без оплати", value: "4", icon: Wallet },
  { label: "Нові діалоги", value: "3", icon: MessageCircle },
  { label: "Виручка за місяць", value: "186 320,00 ₴", icon: TrendingUp },
] as const;

const ORDER_STATUSES: Record<
  string,
  { label: string; bg: string; text: string; dot: string }
> = {
  Підтверджено: {
    label: "Підтверджено",
    bg: "bg-[#ecf3fe]",
    text: "text-[#315c9c]",
    dot: "bg-[#315c9c]",
  },
  "У виробництві": {
    label: "У виробництві",
    bg: "bg-[#f2eefd]",
    text: "text-[#624698]",
    dot: "bg-[#624698]",
  },
  "До відправки": {
    label: "До відправки",
    bg: "bg-[#fff3dc]",
    text: "text-[#905510]",
    dot: "bg-[#905510]",
  },
  Відправлено: {
    label: "Відправлено",
    bg: "bg-[#ecf3fe]",
    text: "text-[#315c9c]",
    dot: "bg-[#315c9c]",
  },
  Доставлено: {
    label: "Доставлено",
    bg: "bg-[#e2f5ed]",
    text: "text-[#006e4e]",
    dot: "bg-[#006e4e]",
  },
};

const RECENT_ORDERS = [
  { number: "№1042", time: "Сьогодні, 12:12", client: "Оксана Кравець", status: "Підтверджено", amount: "1 490,00 ₴" },
  { number: "№1041", time: "Сьогодні, 11:46", client: "Іван Мороз", status: "У виробництві", amount: "1 240,00 ₴" },
  { number: "№1040", time: "Сьогодні, 11:20", client: "Марія Бойко", status: "До відправки", amount: "745,00 ₴" },
  { number: "№1039", time: "Сьогодні, 10:58", client: "Анна Ткач", status: "Відправлено", amount: "1 860,00 ₴" },
  { number: "№1038", time: "Сьогодні, 10:35", client: "Тарас Данилюк", status: "Підтверджено", amount: "980,00 ₴" },
  { number: "№1037", time: "Сьогодні, 10:10", client: "Ірина Лис", status: "Доставлено", amount: "745,00 ₴" },
] as const;

const ATTENTION_CARDS = [
  { title: "Відмова у відділенні", subtitle: "№1036  ·  Перевірити ТТН", icon: Truck, bg: "bg-[#fff0f0]" },
  { title: "Без руху понад добу", subtitle: "2 завдання у виробництві", icon: Clock, bg: "bg-[#fff3dc]" },
  { title: "Закінчуються заготовки", subtitle: "3 варіанти на складі", icon: Package, bg: "bg-[#f0f4f4]" },
] as const;

const PRODUCTION_ITEMS = [
  { label: "У роботі", value: "6 завдань", valueWeight: "font-medium" },
  { label: "На пакуванні", value: "1 замовлення", valueWeight: "font-semibold" },
] as const;

export default function DashboardPage() {
  const { data: user, isPending } = useCurrentUser();
  const hasBrand = !!user?.memberships?.length;

  const today = new Date();
  const dateStr = today.toLocaleDateString("uk-UA", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  // Brand-specific dashboard content is only requested with a valid
  // brand membership; brandless users see the empty state instead.
  if (!isPending && !hasBrand) {
    return <NoBrandEmptyState />;
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 md:px-6 xl:px-8">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-[26px] font-semibold leading-[36px] text-foreground">
            Огляд за сьогодні
          </h1>
          <p className="text-[13px] leading-[20px] text-[#526366]">{dateStr}</p>
        </div>
        <Button
          className="h-[40px] w-full md:w-[182px] rounded-[8px] bg-primary px-4 text-[14px] font-semibold text-[#f1fff8] hover:bg-primary/90"
          onClick={() => {}}
        >
          <Plus className="size-[18px] mr-2" />
          Нове замовлення
        </Button>
      </div>

      {/* Metrics: single card with 4 columns and vertical dividers */}
      <div className="rounded-[11px] border border-[#e1e7e6] bg-white mb-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
          {METRICS.map((metric, i) => (
            <div
              key={metric.label}
              className={`relative min-h-[106px] px-5 pt-[15px] pb-4 border-[#e1e7e6] ${
                i > 0 ? "border-t" : ""
              } ${i % 2 === 1 ? "sm:border-l" : ""} ${
                i >= 2 ? "sm:border-t" : ""
              } ${i > 0 ? "lg:border-l lg:border-t-0" : ""}`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-[13px] font-medium leading-[18px] text-[#526366]">
                  {metric.label}
                </p>
                <metric.icon className="size-[16px] shrink-0 text-primary" />
              </div>
              <p className="mt-[6px] text-[26px] font-semibold leading-[35px] text-[#131e20]">
                {metric.value}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent orders: real table */}
        <div className="lg:col-span-7 min-w-0">
          <h2 className="text-[17px] font-semibold leading-[25px] text-[#131e20] mb-[13px]">
            Останні замовлення
          </h2>
          <div className="rounded-[10px] border border-[#e1e7e6] bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse">
                <thead>
                  <tr className="h-[42px] bg-[#f7f9f9] text-[12px] font-medium text-[#526366]">
                    <th className="w-[150px] pl-[13px] pr-2 text-left font-medium">
                      Номер
                    </th>
                    <th className="w-[203px] px-2 text-left font-medium">
                      Клієнт
                    </th>
                    <th className="w-[190px] px-2 text-left font-medium">
                      Статус
                    </th>
                    <th className="w-[152px] pl-2 pr-[13px] text-right font-medium">
                      Сума
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {RECENT_ORDERS.map((order) => {
                    const status = ORDER_STATUSES[order.status];
                    return (
                      <tr
                        key={order.number}
                        className="h-[65px] border-t border-[#e1e7e6]"
                      >
                        <td className="pl-[14px] pr-2 align-middle">
                          <p className="text-[14px] font-semibold leading-[21px] text-[#131e20]">
                            {order.number}
                          </p>
                          <p className="text-[12px] leading-[17px] text-[#526366]">
                            {order.time}
                          </p>
                        </td>
                        <td className="px-2 align-middle text-[13px] leading-[21px] text-[#131e20]">
                          {order.client}
                        </td>
                        <td className="px-2 align-middle">
                          <span
                            className={`inline-flex h-[24px] items-center gap-[5px] rounded-[6px] px-2 text-[12px] font-medium leading-[18px] ${status.bg} ${status.text}`}
                          >
                            <span
                              className={`size-[5px] shrink-0 rounded-[2.5px] ${status.dot}`}
                            />
                            {status.label}
                          </span>
                        </td>
                        <td className="pl-2 pr-[13px] align-middle text-right text-[14px] font-semibold leading-[21px] text-[#131e20]">
                          {order.amount}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <Button
            variant="ghost"
            className="mt-3 h-[40px] rounded-[8px] px-3 text-[14px] font-semibold text-[#526366] hover:bg-[#e1e7e6]/60"
            onClick={() => {}}
          >
            <ArrowRight className="size-[18px] mr-2" />
            Усі замовлення
          </Button>
        </div>

        {/* Attention + Production */}
        <div className="lg:col-span-5 flex flex-col gap-5 min-w-0">
          <section>
            <h2 className="text-[17px] font-semibold leading-[24px] text-[#131e20] mb-[14px]">
              Потребують уваги
            </h2>
            <div className="flex flex-col gap-3">
              {ATTENTION_CARDS.map((card) => (
                <div
                  key={card.title}
                  className="flex h-[82px] items-center rounded-[10px] border border-[#e1e7e6] bg-white pl-[15px] pr-[15px]"
                >
                  <div
                    className={`flex size-[40px] shrink-0 items-center justify-center rounded-[10px] ${card.bg}`}
                  >
                    <card.icon className="size-[20px]" />
                  </div>
                  <div className="ml-[14px] flex min-w-0 flex-1 flex-col gap-1">
                    <p className="truncate text-[14px] font-semibold leading-[20px] text-[#131e20]">
                      {card.title}
                    </p>
                    <p className="truncate text-[13px] leading-[18px] text-[#526366]">
                      {card.subtitle}
                    </p>
                  </div>
                  <ChevronRight className="ml-2 size-[18px] shrink-0 text-[#526366]" />
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-[11px] border border-[#e1e7e6] bg-white p-[19px]">
            <h3 className="text-[17px] font-semibold leading-[24px] text-[#131e20]">
              Виробництво
            </h3>
            <div className="mt-[14px]">
              {PRODUCTION_ITEMS.map((item, i) => (
                <div key={item.label}>
                  {i > 0 && <div className="my-[11px] h-px bg-[#e1e7e6]" />}
                  <div className="flex h-[20px] items-center justify-between">
                    <span className="text-[13px] leading-[20px] text-[#526366]">
                      {item.label}
                    </span>
                    <span
                      className={`text-[14px] leading-[20px] text-[#131e20] ${item.valueWeight}`}
                    >
                      {item.value}
                    </span>
                  </div>
                </div>
              ))}
              <Button
                className="mt-[18px] h-[44px] w-full rounded-[8px] bg-primary text-[14px] font-semibold text-[#f1fff8] hover:bg-primary/90"
                onClick={() => {}}
              >
                Відкрити дошку
              </Button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
