import { NextRequest, NextResponse } from 'next/server';
import { createServerServiceClient } from '@/lib/supabase/server';
import { authorizeCalendar } from '@/lib/calendarAuth';
import { clerkIdentityOf, getClerkUserIdentities } from '@/lib/clerkUsers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const COLUMNS = [
  'id',
  'name',
  'address',
  'phone_country',
  'phone_number',
  'logo_url',
  'logo_dark_url',
  'cubicles',
  'business_hours',
  'rtn',
  'is_active',
  'created_at',
  'updated_at',
].join(',');

/**
 * GET /api/clinic-locations — list all clinic locations (authenticated users).
 * Administrators additionally receive each branch's assigned users.
 */
export async function GET() {
  const authz = await authorizeCalendar();
  if ('response' in authz) return authz.response;

  const supabase = createServerServiceClient();
  const { data, error } = await supabase
    .from('clinic_locations')
    .select(COLUMNS)
    .order('name', { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const locations = (data as any[]) ?? [];

  if (authz.role !== 'admin') {
    return NextResponse.json({ locations });
  }

  const { data: prefs, error: prefsError } = await supabase
    .from('user_preferences')
    .select('clerk_user_id, active_location_id')
    .not('active_location_id', 'is', null);

  if (prefsError) {
    console.error('clinic_locations: failed to load assigned users', prefsError.message);
    return NextResponse.json({
      locations: locations.map((location) => ({ ...location, assigned_users: [] })),
    });
  }

  const userIdsByLocation = new Map<string, string[]>();
  for (const pref of (prefs ?? []) as Array<{
    clerk_user_id: string | null;
    active_location_id: string | null;
  }>) {
    if (!pref.clerk_user_id || !pref.active_location_id) continue;
    const ids = userIdsByLocation.get(pref.active_location_id) ?? [];
    if (!ids.includes(pref.clerk_user_id)) ids.push(pref.clerk_user_id);
    userIdsByLocation.set(pref.active_location_id, ids);
  }

  const identities = await getClerkUserIdentities(
    Array.from(new Set(Array.from(userIdsByLocation.values()).flat()))
  );

  const locationsWithUsers = locations.map((location) => ({
    ...location,
    assigned_users: (userIdsByLocation.get(location.id) ?? [])
      .map((id) => {
        const identity = clerkIdentityOf(identities, id);
        return {
          id,
          first_name: identity.first_name,
          last_name: identity.last_name,
          name: identity.name,
          email: identity.email,
          profileImageUrl: identity.profileImageUrl,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'es')),
  }));

  return NextResponse.json({ locations: locationsWithUsers });
}

/** POST /api/clinic-locations — create a clinic location (Administrador only). */
export async function POST(request: NextRequest) {
  const authz = await authorizeCalendar();
  if ('response' in authz) return authz.response;
  if (authz.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return NextResponse.json({ error: 'Body must be an object' }, { status: 400 });
  }
  if (typeof input.name !== 'string' || !input.name.trim()) {
    return NextResponse.json({ error: 'name is required' }, { status: 400 });
  }

  const phoneCountry = typeof input.phone_country === 'string' ? input.phone_country : '+504';
  const cubicles = Array.isArray(input.cubicles)
    ? input.cubicles
    : [{ id: 1, name: 'Cubículo 1', color: '#06b6d4', is_active: true }];

  const payload: Record<string, unknown> = {
    name: input.name.trim(),
    address: typeof input.address === 'string' ? input.address : null,
    phone_country: phoneCountry,
    phone_number:
      typeof input.phone_number === 'string' ? input.phone_number : null,
    logo_url: typeof input.logo_url === 'string' ? input.logo_url : null,
    logo_dark_url:
      typeof input.logo_dark_url === 'string' ? input.logo_dark_url : null,
    cubicles,
    business_hours:
      input.business_hours !== null && input.business_hours !== undefined
        ? input.business_hours
        : null,
    rtn: typeof input.rtn === 'string' ? input.rtn : null,
    is_active: input.is_active !== false,
  };

  const supabase = createServerServiceClient();
  const { data, error } = await supabase
    .from('clinic_locations')
    .insert(payload)
    .select(COLUMNS)
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ location: data }, { status: 201 });
}
