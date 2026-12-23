const KYIV_DATE_FORMAT = new Intl.DateTimeFormat("uk-UA", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Europe/Kyiv",
});

const KYIV_DATETIME_FORMAT = new Intl.DateTimeFormat("uk-UA", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Kyiv",
});

export function formatDateKyiv(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return KYIV_DATE_FORMAT.format(date);
}

export function formatDateTimeKyiv(
  value: Date | string | null | undefined,
): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return KYIV_DATETIME_FORMAT.format(date);
}

export const ROLE_LABELS: Record<string, string> = {
  OWNER: "Власник",
  MANAGER: "Менеджер",
  MEMBER: "Учасник",
};

export const MEMBER_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Активний",
  PENDING_VERIFICATION: "Очікує підтвердження",
  LOCKED: "Заблоковано",
  DISABLED: "Вимкнено",
};

export function roleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
}

export function memberStatusLabel(status: string): string {
  return MEMBER_STATUS_LABELS[status] ?? status;
}

export function initialsOf(
  firstName?: string | null,
  lastName?: string | null,
  email?: string | null,
): string {
  const first = firstName?.trim()?.[0];
  const last = lastName?.trim()?.[0];
  if (first || last) return `${first ?? ""}${last ?? ""}`.toUpperCase();
  return email?.trim()?.[0]?.toUpperCase() ?? "?";
}
