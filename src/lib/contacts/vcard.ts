import type { LocalContact, LocalContactEmail, LocalContactPhone } from './db'
import { fullName } from './db'
import { digitsOnly, getPhoneFormat, inferCountryCode } from './phoneUtils'
import { Capacitor } from '@capacitor/core'
import { AppLauncher } from '@capacitor/app-launcher'

export interface ParsedContact {
  first_name?: string
  last_name?: string
  company?: string
  job_title?: string
  notes?: string
  phones: { type: string; phone_number: string; is_primary?: boolean }[]
  emails: { type: string; email: string; is_primary?: boolean }[]
}

/**
 * Escapes a text fragment for a vCard 3.0 property value (RFC 2426 §3.3).
 * Backslash, semicolon, comma and line feeds must be escaped so parsers
 * (iOS AddressBook, Android Contacts Provider, DAVx5) do not mis-split
 * structured values or truncate names.
 */
export function escapeVCardText(value: string | null | undefined): string {
  return (value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

/**
 * Inverse of escapeVCardText: decodes a vCard 3.0 property value back to the
 * raw text (RFC 2426 §3.3). Applied on import so names such as "Pérez, Jr."
 * round-trip without the escaping artifacts.
 */
export function unescapeVCardText(value: string): string {
  return value
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .replace(/\\n/g, '\n')
}

/**
 * Normalizes a phone number to international E.164 form (RFC 3966 style), e.g.
 * "8855-5983" -> "+50488555983". Local numbers (<= 8 digits) get the default
 * country code prepended; "00" international prefixes are converted to "+";
 * an explicit "+" or an already-international-length number is left intact.
 * Defaults to Honduras (+504) because that is the clinic's home country.
 */
export function formatToE164(phone: string | null | undefined, defaultCountryCode = '+504'): string {
  const cleaned = (phone ?? '').trim()
  if (!cleaned) return ''
  if (cleaned.startsWith('+')) return '+' + cleaned.slice(1).replace(/[^\d]/g, '')
  if (cleaned.startsWith('00')) return '+' + cleaned.slice(2).replace(/[^\d]/g, '')
  const digits = cleaned.replace(/[^\d]/g, '')
  if (!digits) return ''
  const cc = defaultCountryCode.replace(/[^\d]/g, '')
  // Very short local numbers (6-8 digits) are unambiguous local dialing in HN.
  if (digits.length <= 8) return `+${cc}${digits}`
  if (digits.startsWith(cc)) return `+${digits}`
  // Long number without a country code: treat as a full international E.164.
  return `+${digits}`
}

/**
 * Human-friendly rendering of a phone number for the UI, e.g.
 * "+50499999999" -> "+504 9999-9999", "+15048855983" -> "+1 (504) 885-5983".
 * The country is inferred from the E.164 prefix (longest known calling code
 * first) and the national part is grouped with that country's mask; numbers
 * with no known calling code are left as E.164. Display only — dialing and
 * vCard export keep using formatToE164.
 */
export function formatPhoneDisplay(phone: string | null | undefined, defaultCountryCode = '+504'): string {
  const raw = (phone ?? '').trim()
  if (!raw) return ''
  const e164 = formatToE164(raw, defaultCountryCode)
  if (!e164) return raw
  const digits = e164.slice(1)
  const cc = inferCountryCode(digits)
  if (!cc) return e164
  const ccDigits = digitsOnly(cc)
  if (!digits.startsWith(ccDigits)) return e164
  const national = digits.slice(ccDigits.length)
  if (!national) return e164
  return `+${ccDigits} ${getPhoneFormat(cc).format(national)}`
}

const VCARD_MAX_LINE = 75

/**
 * Folds a single vCard logical line so no line exceeds 75 octets, per RFC 2426
 * §2 (lines are folded after a CRLF with a single leading space which parsers
 * transparently unfold). Careful not to split a surrogate pair mid-character.
 */
function foldLine(line: string): string {
  if (line.length <= VCARD_MAX_LINE) return line
  const chunks: string[] = []
  let rest = line
  while (rest.length > VCARD_MAX_LINE) {
    let cut = VCARD_MAX_LINE
    const code = rest.charCodeAt(cut - 1)
    if (code >= 0xd800 && code <= 0xdbff) cut -= 1
    chunks.push(rest.slice(0, cut))
    rest = ' ' + rest.slice(cut)
  }
  chunks.push(rest)
  return chunks.join('\r\n')
}

/**
 * Folds every logical line of a multi-line vCard body (already separated by
 * CRLF) to the RFC 2426 75-octet limit. Older iOS/macOS address book parsers
 * may trim or skip unfold-hostile long fields, so NOTE/ADR/ORG with long
 * values get wrapped instead.
 */
export function foldVCardLines(body: string): string {
  return body
    .split('\r\n')
    .map(foldLine)
    .join('\r\n')
}

export function contactToVCard(c: LocalContact): string {
  const lines: string[] = ['BEGIN:VCARD', 'VERSION:3.0', `UID:${c.id}`]
  lines.push(`FN:${escapeVCardText(fullName(c))}`)
  lines.push(`N:${escapeVCardText(c.last_name ?? '')};${escapeVCardText(c.first_name ?? '')};;;`)
  for (const p of c.phones) {
    const e164 = formatToE164(p.phone_number)
    const typed = `TEL;TYPE=${p.type.toUpperCase()},VOICE;VALUE=uri:tel:${e164}`
    lines.push(e164 ? typed : `TEL;TYPE=${p.type.toUpperCase()}:${escapeVCardText(p.phone_number)}`)
    if (e164) lines.push(`X-SOCIALPROFILE;TYPE=whatsapp:https://wa.me/${e164.replace('+', '')}`)
  }
  for (const e of c.emails) lines.push(`EMAIL;TYPE=${e.type.toUpperCase()}:${escapeVCardText(e.email)}`)
  if (c.company) lines.push(`ORG:${escapeVCardText(c.company)}`)
  if (c.job_title) lines.push(`TITLE:${escapeVCardText(c.job_title)}`)
  if (c.address) lines.push(`ADR:;;${escapeVCardText(c.address.replace(/\r?\n/g, ' '))}`)
  if (c.dob) lines.push(`BDAY:${escapeVCardText(c.dob)}`)
  if (c.notes) lines.push(`NOTE:${escapeVCardText(c.notes.replace(/\r?\n/g, ' '))}`)
  lines.push('END:VCARD')
  return foldVCardLines(lines.join('\r\n'))
}

export function downloadTextFile(name: string, content: string, mime = 'text/vcard'): void {
  const blob = new Blob([content], { type: mime })
  if (Capacitor.isNativePlatform()) {
    // Android WebView blocks <a download> + popups; use the native share sheet
    // (share a .vcf file, save to Drive/TEAMS/etc). Falls back to Web Share
    // text or the legacy anchor when file sharing is unavailable.
    if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function') {
      const file = new File([blob], name, { type: mime })
      if (navigator.canShare({ files: [file] })) {
        void navigator.share({ files: [file], title: name }).catch((err) => {
          if (err?.name !== 'AbortError') legacyDownload(blob, name)
        })
        return
      }
    }
  }
  legacyDownload(blob, name)
}

function legacyDownload(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export function buildMultiVcf(contacts: LocalContact[]): string {
  return contacts.map(contactToVCard).join('\r\n')
}

export function exportContact(c: LocalContact): void {
  downloadTextFile(`${fullName(c).replace(/\s+/g, '_') || 'contacto'}.vcf`, contactToVCard(c))
}

export function exportContacts(contacts: LocalContact[]): void {
  if (contacts.length === 1) {
    exportContact(contacts[0])
    return
  }
  downloadTextFile(`contactos_${new Date().toISOString().slice(0, 10)}.vcf`, buildMultiVcf(contacts))
}

function decodeQuotedPrintable(value: string): string | undefined {
  if (!value.includes('=')) return value
  try {
    let decoded = value.replace(/=\r?\n/g, '')
    decoded = decoded.replace(/=([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    return decodeURIComponent(decoded)
  } catch {
    return value
  }
}

function cleanField(value: string | undefined): string | undefined {
  if (!value) return undefined
  if (value.includes('ENCODING=QUOTED-PRINTABLE') || value.includes('QUOTED-PRINTABLE')) {
    const middle = value.split(':').slice(1).join(':')
    return decodeQuotedPrintable(middle)?.trim()
  }
  const colon = value.indexOf(':')
  return value.slice(colon + 1).trim()
}

function parseCard(lines: string[]): ParsedContact {
  const result: ParsedContact = { phones: [], emails: [] }
  for (const raw of lines) {
    const line = raw.trim()
    const lower = line.toLowerCase()
    if (line.startsWith('FN')) {
      const v = cleanField(line)
      if (v) {
        const parts = unescapeVCardText(v.trim()).split(/\s+/)
        result.first_name = parts[0]
        result.last_name = parts.slice(1).join(' ')
      }
    } else if (lower.startsWith('n:')) {
      const v = cleanField(line)
      if (v) {
        const [last, first] = v.split(';')
        if (!result.first_name) result.first_name = unescapeVCardText(first?.trim() || '') || undefined
        if (!result.last_name) result.last_name = unescapeVCardText(last?.trim() || '') || undefined
      }
    } else if (lower.startsWith('tel')) {
      const valueUri = line.match(/VALUE=uri:tel:(\S+)/i)?.[1]
      const raw = valueUri ?? cleanField(line)
      if (raw) {
        const type = line.match(/TYPE=([^:;\s]+)/i)?.[1]?.split(',')[0]?.toLowerCase()
        result.phones.push({
          type: type ?? 'mobile',
          phone_number: valueUri ? `+${raw.replace(/[^\d]/g, '')}` : raw,
        })
      }
    } else if (lower.startsWith('email')) {
      const v = cleanField(line)
      if (v) {
        const type = line.match(/TYPE=([^:;\s]+)/i)?.[1]?.split(',')[0]?.toLowerCase()
        result.emails.push({ type: type ?? 'work', email: unescapeVCardText(v) })
      }
    } else if (lower.startsWith('org')) {
      result.company = unescapeVCardText(cleanField(line))
    } else if (lower.startsWith('title')) {
      result.job_title = unescapeVCardText(cleanField(line))
    } else if (lower.startsWith('note')) {
      result.notes = unescapeVCardText(cleanField(line))
    }
  }
  return result
}

export function parseVcfText(text: string): ParsedContact[] {
  const cards: ParsedContact[] = []
  // Unfold RFC 2426 continuations (CRLF + space/tab) back into single lines
  // before splitting logical lines, so imported folded vCards parse correctly.
  const unfolded = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n[ \t]/g, '')
  const blocks = unfolded.split('BEGIN:VCARD')
  for (const block of blocks) {
    if (!block.includes('END:VCARD')) continue
    const lines = block.split('\n').filter((l) => l.trim())
    cards.push(parseCard(lines))
  }
  return cards
}

export function whitelistPhoneForWhatsApp(phone: string): string {
  return phone.replace(/[^\d]/g, '')
}

const CLINIC_GREETING = 'Clínica Dental Diamond'

/** Default WhatsApp greeting used by the quick actions ("Hola {nombre}, …"). */
export function whatsappGreeting(patientName?: string): string {
  return patientName ? `Hola ${patientName}, le saludamos de ${CLINIC_GREETING}.` : ''
}

export function whatsappDeepLink(phone: string, patientName?: string): string {
  const e164 = formatToE164(phone)
  const text = whatsappGreeting(patientName)
  if (!e164) {
    const base = `https://wa.me/${whitelistPhoneForWhatsApp(phone)}`
    return text ? `${base}?text=${encodeURIComponent(text)}` : base
  }
  const base = `https://wa.me/${e164.replace('+', '')}`
  return text ? `${base}?text=${encodeURIComponent(text)}` : base
}

/**
 * Opens a WhatsApp chat from any context:
 * - Web / PWA: standard `https://wa.me/<digits>?text=…` in a new tab, which
 *   browser handlers redirect to WhatsApp smoothly.
 * - Native (Capacitor Android): dispatches a `whatsapp://send?phone=…&text=…`
 *   intent straight to the Android OS via `@capacitor/app-launcher`, bypassing
 *   the WebView; falls back to https://wa.me if WhatsApp is not installed.
 */
export async function openWhatsAppDirectly(
  phone: string,
  textMessage = '',
  defaultCountry = '+504',
): Promise<void> {
  // Same runtime-safe launcher as the contacts links; kept as the public name
  // used by the calendar and appointment flows.
  await openWhatsAppConversation(phone, textMessage, defaultCountry)
}

/**
 * Normalizes a number specifically for WhatsApp deep links.
 *
 * `formatToE164` is the canonical formatter and is intentionally left alone for
 * vCard/DAV export and `tel:`/`sms:` links. WhatsApp, however, rejects any path
 * with a leading zero, so a national number written as "0999887766" would
 * otherwise produce `wa.me/0999887766`. Strip the stray 0 and restore the
 * default country code when what remains is national-length.
 */
function normalizeWhatsAppNumber(phone: string, defaultCountry = '+504'): string {
  const e164 = formatToE164(phone, defaultCountry)
  if (!e164) return ''
  if (!e164.startsWith('+0')) return e164
  const rest = e164.slice(2)
  const cc = defaultCountry.replace(/[^\d]/g, '')
  if (!cc || rest.startsWith(cc)) return e164
  return rest.length <= 10 ? `+${cc}${rest}` : `+${rest}`
}

/**
 * Canonical WhatsApp conversation link for a contact:
 * `https://wa.me/<international-digits>[?text=…]`. WhatsApp redirects this to the
 * existing conversation (or a new one), so it is the safe href for the phone
 * number in the list and the detail sheet. Returns '' when there is no usable
 * number, so callers can fall back to plain text.
 */
export function whatsappHref(phone: string, text = '', defaultCountry = '+504'): string {
  const digits = normalizeWhatsAppNumber(phone, defaultCountry).replace('+', '')
  if (!digits) return ''
  return text ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : `https://wa.me/${digits}`
}

/**
 * Detects the Android/Capacitor shell.
 *
 * `Capacitor.isNativePlatform()` is not usable for this: the app is served into
 * the shell from a remote `server.url`, so the bridge can report `web` inside the
 * APK. Probing the injected bridge globals directly is reliable, and `getPlatform`
 * is only consulted when the bridge object is actually present.
 */
export function isNativeShell(): boolean {
  if (typeof window === 'undefined') return false
  const w = window as unknown as {
    AndroidBridge?: unknown
    Capacitor?: { getPlatform?: () => string }
  }
  if (w.AndroidBridge !== undefined) return true
  const platform = w.Capacitor?.getPlatform?.()
  return !!platform && platform !== 'web'
}

/**
 * Opens a WhatsApp conversation in a way that works in every runtime this app
 * ships to (Android shell, PWA, desktop browser).
 *
 * Two traps this deliberately avoids:
 * 1. `@capacitor/app-launcher` has a **web** implementation that calls
 *    `window.open(url)` and resolves — it never rejects. Dispatching the
 *    `whatsapp://` intent unconditionally therefore "succeeded" on the web and
 *    opened an unknown-protocol tab instead of WhatsApp.
 * 2. Navigating the current document to `https://wa.me/...` inside the Android
 *    WebView makes wa.me redirect to `whatsapp://send/...`, which the WebView
 *    then tries to load itself, failing with `net::ERR_UNKNOWN_URL_SCHEME`.
 *
 * So: web/PWA opens wa.me in a new tab synchronously (no `await` beforehand, so
 * it is never popup-blocked); the shell dispatches the OS intent and falls back
 * to the https link through the OS.
 */
export async function openWhatsAppConversation(
  phone: string,
  textMessage = '',
  defaultCountry = '+504',
): Promise<void> {
  const digits = normalizeWhatsAppNumber(phone, defaultCountry).replace('+', '')
  if (!digits || typeof window === 'undefined') return

  const encoded = textMessage ? encodeURIComponent(textMessage) : ''
  const httpsUrl = `https://wa.me/${digits}${encoded ? `?text=${encoded}` : ''}`

  // Web / PWA / desktop: synchronous new tab, still inside the user gesture.
  if (!isNativeShell()) {
    window.open(httpsUrl, '_blank', 'noopener,noreferrer')
    return
  }

  const intentUrl = `whatsapp://send?phone=${digits}${encoded ? `&text=${encoded}` : ''}`
  try {
    // 1) Hand the whatsapp:// scheme to the OS so the WhatsApp app itself opens.
    await AppLauncher.openUrl({ url: intentUrl })
    return
  } catch {
    /* WhatsApp not installed */
  }
  try {
    // 2) Still native: open wa.me through the OS, i.e. in a real browser where
    //    its redirect to WhatsApp is handled correctly.
    await AppLauncher.openUrl({ url: httpsUrl })
    return
  } catch {
    /* fall through */
  }
  // 3) Last resort: a new tab. Never navigate the current document here.
  window.open(httpsUrl, '_blank', 'noopener,noreferrer')
}

export function smsDeepLink(phone: string, body?: string): string {
  const cleaned = formatToE164(phone, '+504')
  return cleaned
    ? body
      ? `sms:${cleaned}?body=${encodeURIComponent(body)}`
      : `sms:${cleaned}`
    : `sms:${phone.replace(/[^\d+]/g, '')}`
}

/** Shares via the native Web Share API; falls back to copying to the clipboard. */
export async function sharePatientContact(
  name: string,
  phone: string,
  email?: string | null,
): Promise<'shared' | 'copied' | 'unsupported'> {
  const waLink = `https://wa.me/${formatToE164(phone).replace('+', '') || whitelistPhoneForWhatsApp(phone)}`
  const lines = [`Paciente: ${name}`, `Teléfono: ${phone}`]
  if (email) lines.push(`Correo: ${email}`)
  const text = lines.join('\n')

  if (typeof navigator === 'undefined') return 'unsupported'
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: `Contacto: ${name}`, text, url: waLink })
      return 'shared'
    } catch {
      return 'unsupported'
    }
  }
  try {
    await navigator.clipboard.writeText(`${name} - ${phone}`)
    return 'copied'
  } catch {
    return 'unsupported'
  }
}

export function openPrintPreview(c: LocalContact): string {
  // Builds the print-preview markup used by <PrintPreviewModal />. Done here so
  // the rendering logic stays in one place; callers must NOT window.open().
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const rows: LocalContactPhone[] = c.phones
  const mails: LocalContactEmail[] = c.emails
  const meta: Array<[string, string]> = (
    [
      ['Dirección', c.address ?? ''],
      ['Fecha de nacimiento', c.dob ?? ''],
      ['Contacto de emergencia', c.emergency_contact ?? ''],
    ] as Array<[string, string]>
  ).filter(([, v]) => v)

  return `<h1>${esc(fullName(c))}</h1>
  <div class="sub">${esc([c.job_title, c.company].filter(Boolean).join(' · ') || 'Contacto')}</div>
  ${rows.length ? `<section><h2>Teléfonos</h2><ul>${rows.map((p) => `<li>${esc(p.phone_number)}</li>`).join('')}</ul></section>` : ''}
  ${mails.length ? `<section><h2>Correos</h2><ul>${mails.map((e) => `<li>${esc(e.email)}</li>`).join('')}</ul></section>` : ''}
  ${c.notes ? `<section><h2>Notas</h2><p>${esc(c.notes)}</p></section>` : ''}
  ${meta.length ? `<section><h2>Información</h2><ul>${meta.map(([k, v]) => `<li><b>${esc(k)}</b>${esc(v)}</li>`).join('')}</ul></section>` : ''}`
}