export interface ClinicBusinessHours {
  open: string;
  close: string;
}

/** Safe fallback when a clinic branch has no `business_hours` configured. */
export const DEFAULT_CLINIC_BUSINESS_HOURS: ClinicBusinessHours = {
  open: '09:00',
  close: '18:00',
};

const CLOCK_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function clock(value: unknown): string | null {
  return typeof value === 'string' && CLOCK_RE.test(value.trim()) ? value.trim() : null;
}

function readRange(raw: Record<string, unknown>): Partial<ClinicBusinessHours> {
  return {
    open: clock(raw.open) ?? clock(raw.start) ?? clock(raw.open_time) ?? clock(raw.from) ?? undefined,
    close: clock(raw.close) ?? clock(raw.end) ?? clock(raw.close_time) ?? clock(raw.to) ?? undefined,
  };
}

const DAY_KEYS = [
  ['sunday', 'domingo'],
  ['monday', 'lunes'],
  ['tuesday', 'martes'],
  ['wednesday', 'miercoles', 'miércoles'],
  ['thursday', 'jueves'],
  ['friday', 'viernes'],
  ['saturday', 'sabado', 'sábado'],
] as const;

/**
 * Read today's opening range from a branch's `business_hours` JSONB.
 * Supports `{ open, close }` / `{ start, end }` objects, weekday-keyed maps,
 * and arrays of `{ day, open, close }`. Anything missing or malformed falls
 * back to the safe default 09:00–18:00 range.
 */
export function getClinicBusinessHours(
  raw: unknown,
  dayIndex: number = new Date().getDay()
): ClinicBusinessHours {
  const fallback = { ...DEFAULT_CLINIC_BUSINESS_HOURS };
  if (!raw || typeof raw !== 'object') return fallback;

  if (Array.isArray(raw)) {
    const dayKeys: readonly string[] = [
      String(dayIndex),
      ...(DAY_KEYS[dayIndex] ?? []),
    ];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const day = rec.day ?? rec.dia ?? rec.weekday;
      if (typeof day !== 'string') continue;
      if (!dayKeys.includes(day.trim().toLowerCase())) continue;
      const range = readRange(rec);
      return {
        open: range.open ?? fallback.open,
        close: range.close ?? fallback.close,
      };
    }
    const direct = raw
      .map((item) => (item && typeof item === 'object' ? readRange(item as Record<string, unknown>) : null))
      .find((range): range is Partial<ClinicBusinessHours> => !!range && !!range.open && !!range.close);
    return {
      open: direct?.open ?? fallback.open,
      close: direct?.close ?? fallback.close,
    };
  }

  const rec = raw as Record<string, unknown>;
  const direct = readRange(rec);
  if (direct.open && direct.close) {
    return { open: direct.open, close: direct.close };
  }

  for (const key of DAY_KEYS[dayIndex] ?? []) {
    const dayValue = rec[key];
    if (!dayValue || typeof dayValue !== 'object') continue;
    const range = readRange(dayValue as Record<string, unknown>);
    if (range.open || range.close) {
      return {
        open: range.open ?? fallback.open,
        close: range.close ?? fallback.close,
      };
    }
  }

  return {
    open: direct.open ?? fallback.open,
    close: direct.close ?? fallback.close,
  };
}

export function isWithinBusinessHours(time: string, hours: ClinicBusinessHours): boolean {
  return CLOCK_RE.test(time) && time >= hours.open && time < hours.close;
}
