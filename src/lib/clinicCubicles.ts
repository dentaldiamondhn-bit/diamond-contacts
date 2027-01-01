export interface ClinicCubicle {
  id: number;
  name: string;
  color: string;
  is_active: boolean;
}

export const DEFAULT_CUBICLE_COLOR = '#06b6d4';

export const DEFAULT_CLINIC_CUBICLE: ClinicCubicle = {
  id: 1,
  name: 'Cubículo 1',
  color: DEFAULT_CUBICLE_COLOR,
  is_active: true,
};

/**
 * Normalize the `clinic_locations.cubicles` JSONB into a predictable list.
 * Accepts numeric ids (or numeric strings) because the `events.cubiculo`
 * column is an integer. Missing/null config falls back to the legacy single
 * cubicle; an explicit empty/invalid array means no cubicles configured.
 */
export function normalizeClinicCubicles(raw: unknown): ClinicCubicle[] {
  if (!Array.isArray(raw)) return [{ ...DEFAULT_CLINIC_CUBICLE }];

  const seen = new Set<number>();
  const parsed: ClinicCubicle[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawId = rec.id;
    const id =
      typeof rawId === 'number'
        ? rawId
        : typeof rawId === 'string' && rawId.trim() !== ''
          ? Number(rawId)
          : NaN;
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);

    const name =
      typeof rec.name === 'string' && rec.name.trim() !== ''
        ? rec.name.trim()
        : `Cubículo ${id}`;
    const color =
      typeof rec.color === 'string' && rec.color.trim() !== ''
        ? rec.color.trim()
        : DEFAULT_CUBICLE_COLOR;
    parsed.push({ id, name, color, is_active: rec.is_active !== false });
  }

  if (parsed.length > 0) return parsed;
  return raw.length > 0 ? [{ ...DEFAULT_CLINIC_CUBICLE }] : [];
}

export function getActiveClinicCubicles(raw: unknown): ClinicCubicle[] {
  return normalizeClinicCubicles(raw).filter((c) => c.is_active);
}

export function defaultCubicleForLocation(raw: unknown): number | null {
  return getActiveClinicCubicles(raw)[0]?.id ?? null;
}

export function shouldShowCubicleSelector(raw: unknown): boolean {
  return getActiveClinicCubicles(raw).length > 1;
}

export function getCubicleLabel(raw: unknown, cubicleId: number | null | undefined): string {
  if (cubicleId === null || cubicleId === undefined) return '';
  const cubicle = normalizeClinicCubicles(raw).find((c) => c.id === cubicleId);
  return cubicle?.name ?? `Cubículo ${cubicleId}`;
}

export function getCubicleColor(raw: unknown, cubicleId: number | null | undefined): string {
  if (cubicleId === null || cubicleId === undefined) return DEFAULT_CUBICLE_COLOR;
  return normalizeClinicCubicles(raw).find((c) => c.id === cubicleId)?.color ?? DEFAULT_CUBICLE_COLOR;
}

export interface CubiculoResolution {
  ok: boolean;
  cubiculo: number | null;
  error?: string;
}

/**
 * Validate a requested cubicle against the location's active cubicles.
 * Empty/null is allowed unless the location has exactly one active cubicle and
 * `autoAssignSingle` is set (single-cubicle branches auto-assign it).
 */
export function resolveCubicleForLocation(
  rawCubicles: unknown,
  value: unknown,
  options: { autoAssignSingle?: boolean } = {}
): CubiculoResolution {
  const active = getActiveClinicCubicles(rawCubicles);

  if (value === null || value === undefined || value === '') {
    if (options.autoAssignSingle && active.length === 1) {
      return { ok: true, cubiculo: active[0].id };
    }
    return { ok: true, cubiculo: null };
  }

  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;
  if (!Number.isInteger(n) || n <= 0) {
    return { ok: false, cubiculo: null, error: 'cubiculo inválido' };
  }
  if (!active.some((c) => c.id === n)) {
    return { ok: false, cubiculo: null, error: `El cubículo ${n} no está disponible en esta clínica` };
  }
  return { ok: true, cubiculo: n };
}
