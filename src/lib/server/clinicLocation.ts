import { createServerServiceClient } from '@/lib/supabase/server';

export interface ClinicLocation {
  id: string;
  name: string;
  address: string | null;
  phone_country: string;
  phone_number: string | null;
  logo_url: string | null;
  logo_dark_url: string | null;
  cubicles: any[];
  business_hours: any | null;
  rtn: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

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

const DEFAULT_LOCATION: ClinicLocation = {
  id: '',
  name: '',
  address: null,
  phone_country: '+504',
  phone_number: null,
  logo_url: '/Logo.svg',
  logo_dark_url: null,
  cubicles: [{ id: 1, name: 'Cubículo 1', color: '#06b6d4', is_active: true }],
  business_hours: null,
  rtn: null,
  is_active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

export async function getActiveClinicLocationForUser(userId: string): Promise<ClinicLocation> {
  const supabase = createServerServiceClient();

  try {
    const { data: prefs, error: prefsError } = await supabase
      .from('user_preferences')
      .select('active_location_id')
      .eq('clerk_user_id', userId)
      .limit(1)
      .single();

    if (prefsError && prefsError.code !== 'PGRST116') {
      console.error('Error fetching user preferences:', prefsError);
    }

    const activeLocationId = prefs?.active_location_id ?? null;

    let query = supabase.from('clinic_locations').select(COLUMNS).eq('is_active', true);

    if (activeLocationId) {
      query = query.eq('id', activeLocationId);
    }

    query = query.order('name', { ascending: true }).limit(1);

    const { data, error } = await query.single();

    if (error) {
      if (error.code === 'PGRST116') {
        const { data: fallback, error: fallbackError } = await supabase
          .from('clinic_locations')
          .select(COLUMNS)
          .eq('is_active', true)
          .order('name', { ascending: true })
          .limit(1)
          .single();

        if (fallbackError || !fallback) {
          return DEFAULT_LOCATION;
        }
        return fallback as unknown as ClinicLocation;
      }
      console.error('Error fetching clinic location:', error);
      return DEFAULT_LOCATION;
    }

    return data as unknown as ClinicLocation;
  } catch (err) {
    console.error('Unexpected error in getActiveClinicLocationForUser:', err);
    return DEFAULT_LOCATION;
  }
}

/**
 * Resolves the clinic identity that belongs to a saved gift certificate.
 * Certificates stamped with a location keep it forever; unstamped legacy
 * certificates fall back to the issuer's active location (historical behavior).
 */
export async function getClinicLocationForCertificate(certificate: {
  clinicLocationId?: string | null;
  issuedByUserId?: string | null;
}): Promise<ClinicLocation> {
  if (certificate.clinicLocationId) {
    const byId = await getClinicLocationById(certificate.clinicLocationId);
    if (byId) return byId;
  }
  return getActiveClinicLocationForUser(certificate.issuedByUserId || '');
}

export async function getClinicLocationById(locationId: string): Promise<ClinicLocation | null> {
  const supabase = createServerServiceClient();

  const { data, error } = await supabase
    .from('clinic_locations')
    .select(COLUMNS)
    .eq('id', locationId)
    .single();

  if (error) {
    if (error.code !== 'PGRST116') {
      console.error('Error fetching clinic location by ID:', error);
    }
    return null;
  }

  return data as unknown as ClinicLocation;
}

export async function getAllClinicLocations(): Promise<ClinicLocation[]> {
  const supabase = createServerServiceClient();

  const { data, error } = await supabase
    .from('clinic_locations')
    .select(COLUMNS)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Error fetching clinic locations:', error);
    return [];
  }

  return (data ?? []) as unknown as ClinicLocation[];
}

export async function getDefaultActiveClinicLocation(): Promise<ClinicLocation> {
  const supabase = createServerServiceClient();

  const { data, error } = await supabase
    .from('clinic_locations')
    .select(COLUMNS)
    .eq('is_active', true)
    .order('name', { ascending: true })
    .limit(1)
    .single();

  if (error || !data) {
    return DEFAULT_LOCATION;
  }

  return data as unknown as ClinicLocation;
}