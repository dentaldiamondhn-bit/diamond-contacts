import type { ClinicLocation } from '@/lib/server/clinicLocation';

export interface ClinicLocationDisplay {
  id: string;
  name: string;
  address: string | null;
  phone_country: string;
  phone_number: string | null;
  logo_url: string | null;
  logo_dark_url: string | null;
  rtn: string | null;
  is_active: boolean;
}

const DEFAULT_DISPLAY: ClinicLocationDisplay = {
  id: '',
  name: '',
  address: null,
  phone_country: '+504',
  phone_number: null,
  logo_url: '/Logo.svg',
  logo_dark_url: null,
  rtn: null,
  is_active: true,
};

function normalizeLocation(loc: ClinicLocation | ClinicLocationDisplay | null | undefined): ClinicLocationDisplay {
  if (!loc) return DEFAULT_DISPLAY;
  return {
    id: loc.id ?? '',
    name: loc.name ?? DEFAULT_DISPLAY.name,
    address: loc.address ?? DEFAULT_DISPLAY.address,
    phone_country: loc.phone_country ?? DEFAULT_DISPLAY.phone_country,
    phone_number: loc.phone_number ?? DEFAULT_DISPLAY.phone_number,
    logo_url: loc.logo_url ?? DEFAULT_DISPLAY.logo_url,
    logo_dark_url: loc.logo_dark_url ?? DEFAULT_DISPLAY.logo_dark_url,
    rtn: loc.rtn ?? DEFAULT_DISPLAY.rtn,
    is_active: loc.is_active ?? true,
  };
}

function clinicPhoneDigits(loc: ClinicLocationDisplay): string {
  return loc.phone_number?.replace(/\D/g, '') ?? '';
}

function clinicCountryDigits(loc: ClinicLocationDisplay): string {
  return loc.phone_country?.replace(/\D/g, '') ?? '';
}

function formatLocalPhoneDigits(digits: string): string {
  return digits.length === 8 ? `${digits.slice(0, 4)}-${digits.slice(4)}` : digits;
}

export function formatClinicPhoneLocal(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  return formatLocalPhoneDigits(clinicPhoneDigits(loc));
}

export function formatClinicPhone(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  const country = clinicCountryDigits(loc);
  const number = clinicPhoneDigits(loc);
  if (!number) return '';
  const formatted = formatLocalPhoneDigits(number);
  return country ? `+${country} ${formatted}` : formatted;
}

export function getClinicLogo(
  location: ClinicLocation | ClinicLocationDisplay | null | undefined,
  theme: 'light' | 'dark' = 'light'
): string {
  const loc = normalizeLocation(location);
  if (theme === 'dark' && loc.logo_dark_url) {
    return loc.logo_dark_url;
  }
  return loc.logo_url || DEFAULT_DISPLAY.logo_url;
}

export function getClinicAddress(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  return loc.address ?? '';
}

export function getClinicName(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  return loc.name;
}

export function getClinicRTN(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  return loc.rtn ?? '';
}

export function getClinicFooter(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  const parts: string[] = [];
  if (loc.name) parts.push(loc.name);
  if (loc.address) parts.push(loc.address.split(',')[0].trim());
  const phone = formatClinicPhone(loc);
  if (phone) parts.push(phone);
  return parts.join(' · ');
}

export function getClinicContactLines(
  location: ClinicLocation | ClinicLocationDisplay | null | undefined
): string[] {
  const loc = normalizeLocation(location);
  const lines: string[] = [];
  if (loc.name) lines.push(loc.name);
  if (loc.address) lines.push(loc.address);
  const phone = formatClinicPhone(loc);
  if (phone) lines.push(`Tel: ${phone}`);
  return lines;
}

export function getClinicShortAddress(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  if (!loc.address) return '';
  const parts = loc.address.split(',').map((part) => part.trim()).filter(Boolean);
  return parts.slice(0, 2).join(', ');
}

export function getClinicCity(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  if (!loc.address) return '';
  const parts = loc.address.split(',').map((part) => part.trim()).filter(Boolean);
  return parts.length >= 3 ? parts[parts.length - 2] : '';
}

export function getClinicWhatsAppHref(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  const country = clinicCountryDigits(loc);
  const number = clinicPhoneDigits(loc);
  if (!number) return '';
  return `https://wa.me/${country}${number}`;
}

export function formatClinicPhoneForTel(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  const country = clinicCountryDigits(loc);
  const number = clinicPhoneDigits(loc);
  if (!number) return '';
  return `+${country}${number}`;
}

export function getDisplayLocation(location: ClinicLocation | ClinicLocationDisplay | null | undefined): ClinicLocationDisplay {
  return normalizeLocation(location);
}