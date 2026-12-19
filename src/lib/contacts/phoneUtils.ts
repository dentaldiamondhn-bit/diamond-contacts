// Country calling codes and per-country phone formatting, ported from
// diamond-calendar (src/utils/phoneUtils.ts + src/utils/formatUtils.ts) so
// both apps mask, placeholder and validate phone input the same way.
//
// Storage contract: `contact_phones.phone_number` stays canonical E.164
// ("+50499999999"); `phone_country` ("504") is edit/display metadata that
// tells the editor which national mask to apply.

export interface CountryOption {
  code: string
  name: string
  flag: string
}

export const countries: CountryOption[] = [
  { code: '504', name: 'Honduras', flag: '🇭🇳' },
  { code: '1', name: 'USA/Canadá', flag: '🇺🇸' },
  { code: '52', name: 'México', flag: '🇲🇽' },
  { code: '502', name: 'Guatemala', flag: '🇬🇹' },
  { code: '506', name: 'Costa Rica', flag: '🇨🇷' },
  { code: '503', name: 'El Salvador', flag: '🇸🇻' },
  { code: '505', name: 'Nicaragua', flag: '🇳🇮' },
  { code: '507', name: 'Panamá', flag: '🇵🇦' },
  { code: '34', name: 'España', flag: '🇪🇸' },
  { code: '54', name: 'Argentina', flag: '🇦🇷' },
  { code: '57', name: 'Colombia', flag: '🇨🇴' },
]

export interface PhoneFormat {
  /** Expected number of NATIONAL digits (calling code excluded). */
  national: number
  format: (value: string) => string
  validate: (value: string) => boolean
  placeholder: string
}

export const phoneFormats: Record<string, PhoneFormat> = {
  '504': {
    national: 8,
    format: (value: string) => {
      const cleaned = value.replace(/\D/g, '')
      const limited = cleaned.substring(0, 8)
      if (limited.length <= 4) return limited
      return `${limited.slice(0, 4)}-${limited.slice(4)}`
    },
    validate: (value: string) => /^\d{8}$/.test(value.replace(/\D/g, '')),
    placeholder: 'XXXX-XXXX',
  },
  '1': {
    national: 10,
    format: (value: string) => {
      const cleaned = value.replace(/\D/g, '')
      const limited = cleaned.substring(0, 10)
      if (limited.length <= 3) return limited
      if (limited.length <= 6) return `(${limited.slice(0, 3)}) ${limited.slice(3)}`
      return `(${limited.slice(0, 3)}) ${limited.slice(3, 6)}-${limited.slice(6, 10)}`
    },
    validate: (value: string) => /^\d{10}$/.test(value.replace(/\D/g, '')),
    placeholder: '(XXX) XXX-XXXX',
  },
  '52': {
    national: 10,
    format: (value: string) => {
      const cleaned = value.replace(/\D/g, '')
      const limited = cleaned.substring(0, 10)
      if (limited.length <= 3) return limited
      if (limited.length <= 6) return `${limited.slice(0, 3)}-${limited.slice(3)}`
      return `${limited.slice(0, 3)}-${limited.slice(3, 6)}-${limited.slice(6, 10)}`
    },
    validate: (value: string) => /^\d{10}$/.test(value.replace(/\D/g, '')),
    placeholder: 'XXX-XXX-XXXX',
  },
  '502': {
    national: 8,
    format: (value: string) => {
      const cleaned = value.replace(/\D/g, '')
      const limited = cleaned.substring(0, 8)
      if (limited.length <= 4) return limited
      return `${limited.slice(0, 4)}-${limited.slice(4)}`
    },
    validate: (value: string) => /^\d{8}$/.test(value.replace(/\D/g, '')),
    placeholder: 'XXXX-XXXX',
  },
  '503': {
    national: 8,
    format: (value: string) => {
      const cleaned = value.replace(/\D/g, '')
      const limited = cleaned.substring(0, 8)
      if (limited.length <= 4) return limited
      return `${limited.slice(0, 4)}-${limited.slice(4)}`
    },
    validate: (value: string) => /^\d{8}$/.test(value.replace(/\D/g, '')),
    placeholder: 'XXXX-XXXX',
  },
  '506': {
    national: 8,
    format: (value: string) => {
      const cleaned = value.replace(/\D/g, '')
      const limited = cleaned.substring(0, 8)
      if (limited.length <= 4) return limited
      return `${limited.slice(0, 4)}-${limited.slice(4)}`
    },
    validate: (value: string) => /^\d{8}$/.test(value.replace(/\D/g, '')),
    placeholder: 'XXXX-XXXX',
  },
  '505': {
    national: 8,
    format: (value: string) => {
      const cleaned = value.replace(/\D/g, '')
      const limited = cleaned.substring(0, 8)
      if (limited.length <= 4) return limited
      return `${limited.slice(0, 4)}-${limited.slice(4)}`
    },
    validate: (value: string) => /^\d{8}$/.test(value.replace(/\D/g, '')),
    placeholder: 'XXXX-XXXX',
  },
  '507': {
    national: 8,
    format: (value: string) => {
      const cleaned = value.replace(/\D/g, '')
      const limited = cleaned.substring(0, 8)
      if (limited.length <= 4) return limited
      return `${limited.slice(0, 4)}-${limited.slice(4)}`
    },
    validate: (value: string) => /^\d{8}$/.test(value.replace(/\D/g, '')),
    placeholder: 'XXXX-XXXX',
  },
  '34': {
    national: 9,
    format: (value: string) => {
      const cleaned = value.replace(/\D/g, '')
      const limited = cleaned.substring(0, 9)
      if (limited.length <= 3) return limited
      if (limited.length <= 6) return `${limited.slice(0, 3)} ${limited.slice(3)}`
      return `${limited.slice(0, 3)} ${limited.slice(3, 6)} ${limited.slice(6, 9)}`
    },
    validate: (value: string) => /^\d{9}$/.test(value.replace(/\D/g, '')),
    placeholder: 'XXX XXX XXX',
  },
  '54': {
    national: 10,
    format: (value: string) => {
      const cleaned = value.replace(/\D/g, '')
      const limited = cleaned.substring(0, 10)
      if (limited.length <= 2) return limited
      if (limited.length <= 6) return `${limited.slice(0, 2)} ${limited.slice(2)}`
      return `${limited.slice(0, 2)} ${limited.slice(2, 6)}-${limited.slice(6, 10)}`
    },
    validate: (value: string) => /^\d{10}$/.test(value.replace(/\D/g, '')),
    placeholder: 'XX XXXX-XXXX',
  },
  '57': {
    national: 10,
    format: (value: string) => {
      const cleaned = value.replace(/\D/g, '')
      const limited = cleaned.substring(0, 10)
      if (limited.length <= 3) return limited
      return `${limited.slice(0, 3)} ${limited.slice(3)}`
    },
    validate: (value: string) => /^\d{10}$/.test(value.replace(/\D/g, '')),
    placeholder: 'XXX XXXXXXX',
  },
}

// Calling codes present in `countries` but without a curated mask (or any
// unknown code) get a permissive passthrough instead of diamond-calendar's
// Honduras default: masking a 9-digit Spanish number with the 8-digit HN
// mask would silently truncate it.
const FALLBACK_FORMAT: PhoneFormat = {
  national: 15,
  format: (value: string) => value.replace(/\D/g, '').substring(0, 15),
  validate: (value: string) => /^\d{6,15}$/.test(value.replace(/\D/g, '')),
  placeholder: 'Número',
}

export const digitsOnly = (value: string | null | undefined): string => (value ?? '').replace(/[^\d]/g, '')

export function getPhoneFormat(countryCode: string): PhoneFormat {
  return phoneFormats[countryCode] || FALLBACK_FORMAT
}

export function formatPhoneNumber(value: string, countryCode: string): string {
  return getPhoneFormat(countryCode).format(value)
}

export function validatePhoneNumber(value: string, countryCode: string): boolean {
  return getPhoneFormat(countryCode).validate(value)
}

export function getPhonePlaceholder(countryCode: string): string {
  return getPhoneFormat(countryCode).placeholder
}

export function isKnownCountryCode(code: string | null | undefined): boolean {
  return !!code && countries.some((c) => c.code === code)
}

/**
 * Longest-prefix match of a stored/typed number against the known calling
 * codes: '+50499999999' -> '504', '+15048855983' -> '1' (3-digit codes are
 * tried before 2- and 1-digit ones so Guatemala/Honduras never lose to USA).
 * Returns null when no known code prefixes the digits.
 */
export function inferCountryCode(phone: string | null | undefined): string | null {
  const digits = digitsOnly(phone)
  for (const len of [3, 2, 1]) {
    const prefix = digits.slice(0, len)
    if (prefix && countries.some((c) => c.code === prefix)) return prefix
  }
  return null
}

/**
 * Splits a stored phone_number (E.164 or legacy local form) into the editor's
 * country + masked national number. The stored `phone_country` wins only when
 * the digits actually start with it; otherwise the country is inferred from
 * the E.164 prefix, falling back to the stored value or Honduras.
 *
 * The country code is only stripped when the remainder is a plausible
 * national number (length > national max OR exact cc+national length): an
 * 8-digit HN local that happens to start with "504" must survive intact,
 * matching the legacy formatToE164 round-trip.
 */
export function splitStoredPhone(
  phone: string | null | undefined,
  storedCountry?: string | null,
): { country: string; national: string } {
  const raw = (phone ?? '').trim()
  const stored = isKnownCountryCode(storedCountry) ? (storedCountry as string) : null
  if (!raw) return { country: stored ?? '504', national: '' }

  const digits = digitsOnly(raw)
  const country =
    (stored && digits.startsWith(stored) ? stored : null) ??
    inferCountryCode(raw) ??
    stored ??
    '504'

  const cc = digitsOnly(country)
  const nationalLen = getPhoneFormat(country).national
  let national = digits
  if (digits.startsWith(cc) && digits.length > cc.length && digits.length > nationalLen) {
    const rest = digits.slice(cc.length)
    if (rest.length <= nationalLen) national = rest
  }
  return { country, national: formatPhoneNumber(national, country) }
}

/**
 * Builds canonical E.164 from a (masked) national number + calling code,
 * e.g. ('9999-9999', '504') -> '+50499999999'. The national input never
 * contains the calling code (masks cap it at the national length), so the
 * concatenation is unambiguous.
 */
export function buildE164(national: string | null | undefined, countryCode: string): string {
  const digits = digitsOnly(national)
  const cc = digitsOnly(countryCode)
  if (!digits) return ''
  if (!cc) return `+${digits}`
  return `+${cc}${digits}`
}

/**
 * Country-aware normalization of anything a caller may hand the sync engine:
 * keeps explicit '+…'/'00…' international forms, prepends the selected
 * country code to national numbers, and leaves unrecognized long numbers as
 * full E.164. With no country it reproduces the legacy formatToE164('+504')
 * behavior digit-for-digit.
 */
export function normalizePhoneToE164(phone: string | null | undefined, countryCode?: string | null): string {
  const cleaned = (phone ?? '').trim()
  if (!cleaned) return ''
  if (cleaned.startsWith('+')) return '+' + digitsOnly(cleaned.slice(1))
  if (cleaned.startsWith('00')) return '+' + digitsOnly(cleaned.slice(2))
  const digits = digitsOnly(cleaned)
  if (!digits) return ''
  const cc = digitsOnly(countryCode) || '504'
  const nationalLen = getPhoneFormat(cc).national
  if (digits.startsWith(cc) && digits.length === cc.length + nationalLen) return '+' + digits
  if (digits.length <= nationalLen) return `+${cc}${digits}`
  return '+' + digits
}