import { NextRequest, NextResponse } from 'next/server';
import { createServerServiceClient } from '@/lib/supabase/server';
import { authorizeCalendar } from '@/lib/calendarAuth';
import { CLINIC_TIME_ZONE, clinicWallClockTimestamp, formatClock12 } from '@/calendario/rbcAdapter';
import {
  findDentistConflicts,
  dentistConflictMessage,
  findInviteeConflicts,
  inviteeConflictMessage,
  filterConflictCheckableIds,
} from '@/lib/dentistAvailability';
import { getActiveClinicLocationForUser, getClinicLocationById } from '@/lib/server/clinicLocation';
import {
  getActiveClinicCubicles,
  getCubicleLabel,
  resolveCubicleForLocation,
} from '@/lib/clinicCubicles';

export const runtime = 'nodejs';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Strip stray `:ss` (browser time inputs / legacy rows) → `HH:MM`, else blank. */
function normalizeStoredTime(t?: string | null): string {
  const [h = '', m = ''] = (t ?? '').split(':');
  const hh = h.trim().padStart(2, '0');
  const mm = m.slice(0, 2) || '00';
  const valid = /^\d{2}$/.test(hh) && Number(hh) <= 23 && /^\d{2}$/.test(mm) && Number(mm) <= 59;
  return valid ? `${hh}:${mm}` : '';
}

interface CubicleConflictResult {
  hasConflict: boolean;
  conflictingEvent?: any;
  otherCubiculoFree: boolean;
  suggestedCubiculo: number | null;
}

function overlaps(startTime: string, endTime: string, eventStart: string, eventEnd: string): boolean {
  return eventStart < endTime && eventEnd > startTime;
}

/** Check for cubicle conflicts on a given date/time within one clinic branch. */
async function checkCubiculoConflict(
  supabase: ReturnType<typeof createServerServiceClient>,
  params: {
    cubiculo: number;
    date: string;
    startTime: string;
    endTime: string;
    locationId: string | null;
    cubiclesRaw: unknown;
    excludeEventId?: number;
  }
): Promise<CubicleConflictResult> {
  const { cubiculo, date, startTime, endTime, locationId, cubiclesRaw, excludeEventId } = params;

  let query = supabase
    .from('events')
    .select('id, patient_name, dentist, start_time, end_time, cubiculo, status')
    .eq('cubiculo', cubiculo)
    .eq('date', date)
    .neq('status', 'cancelled');

  query = locationId ? query.eq('location_id', locationId) : query.is('location_id', null);
  if (excludeEventId) query = query.neq('id', excludeEventId);

  const { data: events, error } = await query;
  if (error) throw error;

  for (const event of events || []) {
    const eventStart = normalizeStoredTime(event.start_time);
    const eventEnd = normalizeStoredTime(event.end_time);
    if (!overlaps(startTime, endTime, eventStart, eventEnd)) continue;

    let suggestedCubiculo: number | null = null;
    const candidates = getActiveClinicCubicles(cubiclesRaw).filter((c) => c.id !== cubiculo);
    for (const candidate of candidates) {
      let candidateQuery = supabase
        .from('events')
        .select('id, start_time, end_time')
        .eq('cubiculo', candidate.id)
        .eq('date', date)
        .neq('status', 'cancelled');
      candidateQuery = locationId
        ? candidateQuery.eq('location_id', locationId)
        : candidateQuery.is('location_id', null);
      if (excludeEventId) candidateQuery = candidateQuery.neq('id', excludeEventId);

      const { data: otherEvents, error: otherError } = await candidateQuery;
      if (otherError) throw otherError;

      const busy = (otherEvents || []).some((otherEvent) =>
        overlaps(
          startTime,
          endTime,
          normalizeStoredTime(otherEvent.start_time),
          normalizeStoredTime(otherEvent.end_time)
        )
      );
      if (!busy) {
        suggestedCubiculo = candidate.id;
        break;
      }
    }

    return {
      hasConflict: true,
      conflictingEvent: event,
      otherCubiculoFree: suggestedCubiculo !== null,
      suggestedCubiculo,
    };
  }

  return { hasConflict: false, otherCubiculoFree: true, suggestedCubiculo: null };
}

function cubiculoConflictBody(
  cubiculo: number,
  result: CubicleConflictResult,
  cubiclesRaw: unknown
): { message: string; conflict: Record<string, unknown> } {
  const conflictEvent = result.conflictingEvent;
  const cubicleName = getCubicleLabel(cubiclesRaw, cubiculo) || `Cubículo ${cubiculo}`;
  const suggestedName =
    result.suggestedCubiculo !== null
      ? getCubicleLabel(cubiclesRaw, result.suggestedCubiculo) || `Cubículo ${result.suggestedCubiculo}`
      : null;
  const message =
    `El ${cubicleName} ya está ocupado de ${formatClock12(conflictEvent.start_time)} a ` +
    `${formatClock12(conflictEvent.end_time)} por ${conflictEvent.patient_name || 'un paciente'}` +
    `${conflictEvent.dentist ? ` (${conflictEvent.dentist})` : ''}.` +
    (suggestedName
      ? ` ${suggestedName} está libre en ese horario.`
      : ' No hay otro cubículo libre en ese horario.');
  return {
    message,
    conflict: {
      cubiculo,
      cubicleName,
      conflictingEvent: conflictEvent,
      otherCubiculoFree: result.otherCubiculoFree,
      suggestedCubiculo: result.suggestedCubiculo,
      suggestedCubicleName: suggestedName,
    },
  };
}

async function resolveLocationForEventRequest(userId: string, rawLocationId: unknown) {
  const id = typeof rawLocationId === 'string' ? rawLocationId.trim() : '';
  if (id) {
    if (!UUID_RE.test(id)) throw new ApiValidationError('location_id inválido');
    const location = await getClinicLocationById(id);
    if (!location) throw new ApiValidationError('La clínica seleccionada no existe');
    return location;
  }
  return getActiveClinicLocationForUser(userId);
}

class ApiValidationError extends Error {
  status = 400;
  constructor(message: string) {
    super(message);
    this.name = 'ApiValidationError';
  }
}

export async function GET(req: NextRequest) {
  const authz = await authorizeCalendar();
  if ('response' in authz) return authz.response;
  const { userId } = authz;

  const { searchParams } = new URL(req.url);
  const dateFrom = searchParams.get('date_from');
  const dateTo = searchParams.get('date_to');
  if (dateFrom && !DATE_RE.test(dateFrom)) {
    return NextResponse.json({ error: 'date_from must be YYYY-MM-DD' }, { status: 400 });
  }
  if (dateTo && !DATE_RE.test(dateTo)) {
    return NextResponse.json({ error: 'date_to must be YYYY-MM-DD' }, { status: 400 });
  }
  const locationIdParam = (searchParams.get('location_id') || '').trim();
  if (locationIdParam && !UUID_RE.test(locationIdParam)) {
    return NextResponse.json({ error: 'location_id inválido' }, { status: 400 });
  }

  try {
    const supabase = createServerServiceClient();
    const locationFilter = locationIdParam || (await getActiveClinicLocationForUser(userId)).id || null;
    const aliasIds = [userId];
    const { data: inviteeRows } = await supabase
      .from('event_invitees')
      .select('event_id')
      .in('user_id', aliasIds);
    const inviteeEventIds = (inviteeRows ?? [])
      .map((r) => Number(r.event_id))
      .filter((n) => Number.isFinite(n));

    // Owned events are scoped to the active clinic branch; invited events stay
    // visible across branches so cross-location invitations appear in the
    // invitee's calendar.
    const orParts: string[] = [];
    if (locationFilter) {
      orParts.push(
        `and(user_id.in.(${aliasIds.join(',')}),location_id.eq.${locationFilter})`
      );
    } else {
      orParts.push(`user_id.in.(${aliasIds.join(',')})`);
    }
    if (inviteeEventIds.length > 0) {
      orParts.push(`id.in.(${inviteeEventIds.join(',')})`);
    }

    let query = supabase.from('events').select('*').or(orParts.join(','));

    if (dateFrom) query = query.gte('date', dateFrom);
    if (dateTo) query = query.lte('date', dateTo);

    const { data, error: dbError } = await query
      .order('date', { ascending: true })
      .order('start_time', { ascending: true });

    if (dbError) throw dbError;
    return NextResponse.json(data || []);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authz = await authorizeCalendar();
  if ('response' in authz) return authz.response;
  const { userId } = authz;

  try {
    const body = await req.json();
    const {
      title,
      patient_name,
      color,
      notes,
      description,
      location,
      cubiculo,
      event_type,
      status,
      priority,
      reminder_minutes,
      patient_id,
      procedure,
      dentist,
      phone,
      phone_country,
      invitees,
      reminders,
    } = body;

    const supabase = createServerServiceClient();
    const clinicLocation = await resolveLocationForEventRequest(userId, body.location_id);
    const cubiculoResolution = resolveCubicleForLocation(clinicLocation.cubicles, cubiculo, {
      autoAssignSingle: true,
    });
    if (!cubiculoResolution.ok) throw new ApiValidationError(cubiculoResolution.error || 'cubiculo inválido');
    const normalizedCubiculo = cubiculoResolution.cubiculo;
    const eventLocationId = clinicLocation.id || null;

    // Multiple reminder offsets (minutes before start) → `event_reminders`.
    const reminderMinutes: number[] = [
      ...new Set(
        (Array.isArray(reminders) ? reminders : [])
          .map((n: unknown) => Number(n))
          .filter((n) => Number.isFinite(n) && n > 0)
      ),
    ];

    // Invitees = clinic users (doctors/assistants) to book in this slot too.
    const inviteeIds: string[] = [...new Set((Array.isArray(invitees) ? invitees : []) as string[])].filter(Boolean);

    // Server-side dentist availability — refuse with 409 + DENTIST_CONFLICT
    // unless `force_conflict` overrides it.
    const forceConflicts = !!body.force_conflict;
    const effectiveDate = body.date || (() => {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: CLINIC_TIME_ZONE,
        year: 'numeric', month: '2-digit', day: '2-digit',
      }).formatToParts(new Date());
      const v = (t: string) => parts.find(p => p.type === t)?.value || '';
      return `${v('year')}-${v('month')}-${v('day')}`;
    })();
    const effectiveStart = normalizeStoredTime(body.start_time) || '09:00';
    const effectiveEnd = normalizeStoredTime(body.end_time) || '09:30';
    const dentistName = (body.dentist || '').trim();
    if (dentistName && !forceConflicts) {
      const conflicts = await findDentistConflicts(
        supabase, dentistName, effectiveDate, effectiveStart, effectiveEnd
      );
      if (conflicts.length > 0) {
        return NextResponse.json(
          {
            error: dentistConflictMessage(dentistName),
            code: 'DENTIST_CONFLICT',
            conflicts,
          },
          { status: 409 }
        );
      }
    }

    // Inviting books the invitees in this slot too — refuse when an invitee
    // already owns an overlapping event there. admin / tech-support invitees
    // always bypass the time-conflict gate.
    if (inviteeIds.length > 0 && !forceConflicts) {
      const checkable = await filterConflictCheckableIds(supabase, inviteeIds);
      if (checkable.length > 0) {
        const inviteeConflicts = await findInviteeConflicts(
          supabase,
          checkable,
          effectiveDate,
          effectiveStart,
          effectiveEnd
        );
        if (inviteeConflicts.length > 0) {
          return NextResponse.json(
            {
              error: inviteeConflictMessage(inviteeConflicts),
              code: 'INVITEE_CONFLICT',
              conflicts: inviteeConflicts,
            },
            { status: 409 }
          );
        }
      }
    }

    // Cubicle conflict detection (scoped to this clinic branch)
    if (normalizedCubiculo && !forceConflicts) {
      const cubiculoConflict = await checkCubiculoConflict(supabase, {
        cubiculo: normalizedCubiculo,
        date: effectiveDate,
        startTime: effectiveStart,
        endTime: effectiveEnd,
        locationId: eventLocationId,
        cubiclesRaw: clinicLocation.cubicles,
      });
      if (cubiculoConflict.hasConflict) {
        const { message, conflict } = cubiculoConflictBody(
          normalizedCubiculo,
          cubiculoConflict,
          clinicLocation.cubicles
        );
        return NextResponse.json(
          { error: message, code: 'CUBICULO_CONFLICT', conflict },
          { status: 409 }
        );
      }
    }

    const baseInsert: Record<string, unknown> = {
      user_id: userId,
      title: title || `Cita - ${patient_name}`,
      patient_name: patient_name || '',
      date: effectiveDate,
      start_time: effectiveStart,
      end_time: effectiveEnd,
      color: color || '#0d9488',
      notes: notes || '',
    };

    baseInsert.description = description || '';
    baseInsert.location = location || '';
    baseInsert.location_id = eventLocationId;
    baseInsert.cubiculo = normalizedCubiculo;
    baseInsert.event_type = event_type || 'appointment';
    baseInsert.status = status || 'scheduled';
    baseInsert.priority = priority || 'medium';
    baseInsert.reminder_minutes = reminder_minutes ?? 30;
    baseInsert.patient_id = patient_id || null;
    baseInsert.procedure = procedure || '';
    baseInsert.dentist = dentist || '';
    baseInsert.phone = phone || '';
    baseInsert.phone_country = phone_country || '504';

    const { data, error: dbError } = await supabase
      .from('events')
      .insert(baseInsert)
      .select()
      .single();

    if (dbError) {
      return NextResponse.json(
        {
          error: dbError.message,
          code: dbError.code,
          details: dbError.details,
          hint: dbError.hint,
        },
        { status: 400 }
      );
    }

    // Diff-replace invitees (best-effort: the event itself already saved).
    if (inviteeIds.length > 0 && data?.id) {
      const { error: delErr } = await supabase
        .from('event_invitees')
        .delete()
        .eq('event_id', data.id);
      if (delErr) {
        console.error('[events POST] invitee cleanup failed', delErr);
      } else {
        const rows = inviteeIds.map((user_id) => ({
          event_id: data.id,
          user_id,
          status: 'pending',
          created_by: userId,
        }));
        const { error: insErr } = await supabase.from('event_invitees').insert(rows);
        if (insErr) {
          console.error('[events POST] invitee save failed', insErr);
        }
      }
    }

    // Reminders are anchored to the appointment's clinic-local start
    // (event_start − minutes_before), never to now(), so a "1 día antes"
    // reminder fires at the right absolute instant.
    if (reminderMinutes.length > 0 && data?.id) {
      const anchor = clinicWallClockTimestamp(effectiveDate, effectiveStart);
      const reminderRows = reminderMinutes.map((minutes_before) => {
        const fireAt = new Date(anchor.getTime());
        fireAt.setMinutes(fireAt.getMinutes() - minutes_before);
        return { event_id: data.id, minutes_before, reminder_time: fireAt.toISOString() };
      });
      const { error: remErr } = await supabase.from('event_reminders').insert(reminderRows);
      if (remErr) {
        console.error('[events POST] reminders save failed', remErr);
      }
    }

    return NextResponse.json(data, { status: 201 });
  } catch (err: any) {
    if (err instanceof ApiValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const authz = await authorizeCalendar();
  if ('response' in authz) return authz.response;
  const { userId } = authz;

  try {
    const body = await req.json();
    const { id } = body;

    const supabase = createServerServiceClient();
    const { data, error: dbError } = await supabase
      .from('events')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .select('id');

    if (dbError) throw dbError;
    if (!data || data.length === 0) {
      return NextResponse.json(
        { error: 'Evento no encontrado o no tienes permiso para eliminarlo' },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}