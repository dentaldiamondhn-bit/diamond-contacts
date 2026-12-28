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

export const runtime = 'nodejs';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Strip stray `:ss` (browser time inputs / legacy rows) → `HH:MM`, else blank. */
function normalizeStoredTime(t?: string | null): string {
  const [h = '', m = ''] = (t ?? '').split(':');
  const hh = h.trim().padStart(2, '0');
  const mm = m.slice(0, 2) || '00';
  const valid = /^\d{2}$/.test(hh) && Number(hh) <= 23 && /^\d{2}$/.test(mm) && Number(mm) <= 59;
  return valid ? `${hh}:${mm}` : '';
}

function normalizeCubiculo(value: unknown): 1 | 2 | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  if (n === 1 || n === 2) return n;
  throw new ApiValidationError('cubiculo must be 1, 2, or null');
}

/** Check for cubicle conflicts on a given date/time/cubicle. */
async function checkCubiculoConflict(
  supabase: ReturnType<typeof createServerServiceClient>,
  cubiculo: 1 | 2,
  date: string,
  startTime: string,
  endTime: string,
  excludeEventId?: number
): Promise<{ hasConflict: boolean; conflictingEvent?: any; otherCubiculoFree: boolean }> {
  let query = supabase
    .from('events')
    .select('id, patient_name, dentist, start_time, end_time, cubiculo, status')
    .eq('cubiculo', cubiculo)
    .eq('date', date)
    .neq('status', 'cancelled');

  if (excludeEventId) {
    query = query.neq('id', excludeEventId);
  }

  const { data: events, error } = await query;
  if (error) throw error;

  const timeStart = startTime;
  const timeEnd = endTime;

  for (const event of events || []) {
    const eventStart = normalizeStoredTime(event.start_time);
    const eventEnd = normalizeStoredTime(event.end_time);
    // Check for time overlap: existing.start < new.end && existing.end > new.start
    if (eventStart < timeEnd && eventEnd > timeStart) {
      // Check if the other cubicle is free during this slot
      const otherCubiculo = cubiculo === 1 ? 2 : 1;
      const { data: otherEvents } = await supabase
        .from('events')
        .select('id, start_time, end_time')
        .eq('cubiculo', otherCubiculo)
        .eq('date', date)
        .neq('status', 'cancelled');

      let otherCubiculoFree = true;
      if (otherEvents && otherEvents.length > 0) {
        for (const otherEvent of otherEvents) {
          if (normalizeStoredTime(otherEvent.start_time) < timeEnd && normalizeStoredTime(otherEvent.end_time) > timeStart) {
            otherCubiculoFree = false;
            break;
          }
        }
      }

      return {
        hasConflict: true,
        conflictingEvent: event,
        otherCubiculoFree,
      };
    }
  }

  return { hasConflict: false, otherCubiculoFree: true };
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

  try {
    const supabase = createServerServiceClient();
    let query = supabase.from('events').select('*').eq('user_id', userId);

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

    // Cubicle conflict detection
    const normalizedCubiculo = normalizeCubiculo(cubiculo);
    if (normalizedCubiculo && !forceConflicts) {
      const cubiculoConflict = await checkCubiculoConflict(
        supabase,
        normalizedCubiculo,
        effectiveDate,
        effectiveStart,
        effectiveEnd
      );
      if (cubiculoConflict.hasConflict) {
        const conflictEvent = cubiculoConflict.conflictingEvent!;
        const otherCubiculo = normalizedCubiculo === 1 ? 2 : 1;
        const message = `El ${normalizedCubiculo === 1 ? 'Cubículo 1' : 'Cubículo 2'} ya está ocupado de ${formatClock12(conflictEvent.start_time)} a ${formatClock12(conflictEvent.end_time)} por ${conflictEvent.patient_name || 'un paciente'}${conflictEvent.dentist ? ` (${conflictEvent.dentist})` : ''}.${cubiculoConflict.otherCubiculoFree ? ` El ${otherCubiculo === 1 ? 'Cubículo 1' : 'Cubículo 2'} está libre en ese horario.` : ` El ${otherCubiculo === 1 ? 'Cubículo 1' : 'Cubículo 2'} también está ocupado.`}`;
        return NextResponse.json(
          {
            error: message,
            code: 'CUBICULO_CONFLICT',
            conflict: {
              cubiculo: normalizedCubiculo,
              conflictingEvent: conflictEvent,
              otherCubiculoFree: cubiculoConflict.otherCubiculoFree,
              suggestedCubiculo: cubiculoConflict.otherCubiculoFree ? otherCubiculo : null,
            },
          },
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
    baseInsert.cubiculo = normalizeCubiculo(cubiculo);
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