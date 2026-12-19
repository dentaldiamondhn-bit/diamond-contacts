'use client';

import { useState } from 'react';
import { Calendar, Star, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { LocalContact, LocalLabel, PhoneType } from '@/lib/contacts/db';
import { fullName, newLocalId } from '@/lib/contacts/db';
import { createLocalContact, updateLocalContact } from '@/lib/contacts/syncEngine';
import {
  buildE164,
  countries,
  digitsOnly,
  formatPhoneNumber,
  getPhonePlaceholder,
  inferCountryCode,
  splitStoredPhone,
} from '@/lib/contacts/phoneUtils';
import { Modal, ModalContent, ModalHeader, ModalTitle, ModalBody, ModalFooter } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/button';
import { ContactAvatar } from './ContactAvatar';

interface DraftPhone {
  id: string;
  type: PhoneType;
  /** Dial code selected in the country picker (e.g. '504'). */
  country: string;
  /** National number only (never includes the dial code), masked per country. */
  phone_number: string;
  is_primary: boolean;
}

interface DraftContact {
  first_name: string;
  last_name: string;
  notes: string;
  emergency_contact: string;
  is_favorite: boolean;
  is_archived: boolean;
  label_ids: string[];
  phones: DraftPhone[];
}

function emptyDraft(): DraftContact {
  return {
    first_name: '',
    last_name: '',
    notes: '',
    emergency_contact: '',
    is_favorite: false,
    is_archived: false,
    label_ids: [],
    phones: [],
  };
}

function draftFromContact(c: LocalContact): DraftContact {
  return {
    first_name: c.first_name ?? '',
    last_name: c.last_name ?? '',
    notes: c.notes ?? '',
    emergency_contact: c.emergency_contact ?? '',
    is_favorite: c.is_favorite,
    is_archived: c.is_archived,
    label_ids: [...c.label_ids],
    phones: c.phones.map((p) => {
      const { country, national } = splitStoredPhone(p.phone_number, p.country);
      return { id: p.id, type: p.type, country, phone_number: national, is_primary: p.is_primary ?? false };
    }),
  };
}

function emptyPhoneDraft(): DraftPhone {
  return { id: newLocalId(), type: 'mobile', country: '504', phone_number: '', is_primary: false };
}

/**
 * Applies a phone-row edit: typing masks the national digits with the
 * selected country's format; pasting a full international number ('+52 …')
 * switches the country picker to the inferred code and re-masks the rest;
 * changing the country re-masks the digits already typed. Display only —
 * save() rebuilds E.164 via buildE164.
 */
function applyPhoneChange(p: DraftPhone, patch: Partial<DraftPhone>): DraftPhone {
  const next = { ...p, ...patch };
  if (patch.phone_number !== undefined) {
    const pasted = patch.phone_number.trim();
    if (pasted.startsWith('+')) {
      const inferred = inferCountryCode(pasted);
      if (inferred) {
        next.country = inferred;
        next.phone_number = formatPhoneNumber(digitsOnly(pasted).slice(inferred.length), inferred);
      } else {
        next.phone_number = formatPhoneNumber(pasted, p.country);
      }
    } else {
      next.phone_number = formatPhoneNumber(pasted, next.country);
    }
  }
  if (patch.country !== undefined && patch.country !== p.country) {
    next.phone_number = formatPhoneNumber(next.phone_number, next.country);
  }
  return next;
}

interface PhoneRowProps {
  phone: DraftPhone;
  onChange: (patch: Partial<DraftPhone>) => void;
  onRemove: () => void;
}

function PhoneRow({ phone, onChange, onRemove }: PhoneRowProps) {
  return (
    <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/70 p-2 space-y-2">
      <div className="flex items-center gap-2">
        <Select
          aria-label="Tipo de teléfono"
          value={phone.type}
          onChange={(e) => onChange({ type: e.target.value as PhoneType })}
          className="flex-1"
        >
          <option value="mobile">Celular</option>
          <option value="work">Trabajo</option>
          <option value="home">Casa</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="fax">Fax</option>
          <option value="other">Otro</option>
        </Select>
        <Select
          aria-label="Código de país"
          value={phone.country}
          onChange={(e) => onChange({ country: e.target.value })}
          className="flex-1"
        >
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.flag} {c.name} (+{c.code})
            </option>
          ))}
        </Select>
        <button type="button" onClick={onRemove} aria-label="Eliminar teléfono" className="text-slate-400 hover:text-rose-500 shrink-0">
          <X size={16} />
        </button>
      </div>
      <div className="flex items-center gap-2">
        <span
          aria-hidden
          className="shrink-0 flex h-10 items-center rounded-xl border border-slate-200/80 bg-white/70 px-3 text-sm font-medium text-slate-700 dark:border-slate-700/70 dark:bg-slate-800/70 dark:text-slate-200"
        >
          +{phone.country}
        </span>
        <Input
          aria-label="Número de teléfono"
          placeholder={getPhonePlaceholder(phone.country)}
          inputMode="tel"
          autoComplete="tel"
          value={phone.phone_number}
          onChange={(e) => onChange({ phone_number: e.target.value })}
        />
      </div>
    </div>
  );
}

interface ContactEditorModalProps {
  open: boolean;
  editing: LocalContact | null;
  userId?: string;
  labels: LocalLabel[];
  onClose: () => void;
  onCreateAppointment?: (contact: LocalContact) => void;
}

export function ContactEditorModal({ open, editing, userId, labels, onClose, onCreateAppointment }: ContactEditorModalProps) {
  const [draft, setDraft] = useState<DraftContact>(() =>
    editing ? draftFromContact(editing) : emptyDraft(),
  );
  // Trailing "add another number" row. It is part of the form (no button to
  // reveal an input) and only persisted on save when it holds digits.
  const [extraPhone, setExtraPhone] = useState<DraftPhone>(() => emptyPhoneDraft());

  if (!open) return null;

  const set = <K extends keyof DraftContact>(key: K, value: DraftContact[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const toggleLabel = (id: string) =>
    setDraft((d) => ({
      ...d,
      label_ids: d.label_ids.includes(id) ? d.label_ids.filter((l) => l !== id) : [...d.label_ids, id],
    }));

  const updatePhone = (id: string, patch: Partial<DraftPhone>) =>
    set('phones', draft.phones.map((p) => (p.id === id ? applyPhoneChange(p, patch) : p)));

  const removePhone = (id: string) => set('phones', draft.phones.filter((p) => p.id !== id));

  const sectionTitle = (label: string) => (
    <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400 dark:text-zinc-500">{label}</p>
  );

  const save = async (): Promise<LocalContact | undefined> => {
    if (!userId) return;
    const candidates = [...draft.phones, extraPhone];
    const phones = candidates.filter((p) => digitsOnly(p.phone_number));
    if (phones.length > 0 && !phones.some((p) => p.is_primary)) phones[0].is_primary = true;
    const payload = {
      first_name: draft.first_name || null,
      last_name: draft.last_name || null,
      notes: draft.notes || null,
      emergency_contact: draft.emergency_contact || null,
      is_favorite: draft.is_favorite,
      is_archived: draft.is_archived,
      label_ids: draft.label_ids,
      phones: phones.map((p) => ({
        id: p.id,
        type: p.type,
        country: p.country,
        phone_number: buildE164(p.phone_number, p.country),
        is_primary: p.is_primary,
      })),
    };
    if (editing) {
      await updateLocalContact(editing.id, payload);
      return editing;
    } else {
      return await createLocalContact(userId, { ...payload, emails: [] });
    }
  };

  const handleSaveAndCreateAppointment = async () => {
    const contact = await save();
    if (contact) {
      onCreateAppointment?.(contact);
      onClose();
    }
  };

  return (
    <Modal open={open} onOpenChange={onClose} aria-labelledby="contact-editor-modal-title">
      <ModalContent className="max-h-[92vh] flex flex-col overflow-hidden">
        <ModalHeader>
          <ModalTitle id="contact-editor-modal-title">{editing ? 'Editar contacto' : 'Nuevo contacto'}</ModalTitle>
          <button onClick={onClose} aria-label="Cerrar" className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
            <X size={20} />
          </button>
        </ModalHeader>

        <ModalBody className="flex-1 overflow-y-auto space-y-5">
          <div className="flex items-center gap-4">
            <ContactAvatar name={fullName(draft)} size="lg" />
            <div className="grid grid-cols-2 gap-3 flex-1">
              <Input aria-label="Nombre" placeholder="Nombre" value={draft.first_name} onChange={(e) => set('first_name', e.target.value)} />
              <Input aria-label="Apellido" placeholder="Apellido" value={draft.last_name} onChange={(e) => set('last_name', e.target.value)} />
            </div>
          </div>

          <div>
            <div className="mb-2">{sectionTitle('Teléfonos')}</div>
            <div className="space-y-2">
              {draft.phones.map((p) => (
                <PhoneRow
                  key={p.id}
                  phone={p}
                  onChange={(patch) => updatePhone(p.id, patch)}
                  onRemove={() => removePhone(p.id)}
                />
              ))}
              <PhoneRow
                phone={extraPhone}
                onChange={(patch) => setExtraPhone((x) => applyPhoneChange(x, patch))}
                onRemove={() => setExtraPhone(emptyPhoneDraft())}
              />
            </div>
          </div>

          {labels.length > 0 && (
            <div>
              {sectionTitle('Etiquetas')}
              <div className="mt-2 flex flex-wrap gap-2">
                {labels.map((label) => {
                  const active = draft.label_ids.includes(label.id);
                  return (
                    <button
                      key={label.id}
                      type="button"
                      onClick={() => toggleLabel(label.id)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors',
                        active
                          ? 'text-white'
                          : 'text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700',
                      )}
                      style={active ? { backgroundColor: label.color } : undefined}
                    >
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: active ? '#fff' : label.color }} />
                      {label.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            {sectionTitle('Información adicional (optativa)')}
            <div className="mt-2 grid grid-cols-1 gap-3">
              <Input aria-label="Contacto de emergencia" placeholder="Contacto de emergencia" value={draft.emergency_contact} onChange={(e) => set('emergency_contact', e.target.value)} />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1">Notas</label>
            <Textarea placeholder="Notas internas..." value={draft.notes} onChange={(e) => set('notes', e.target.value)} />
          </div>

          <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-200 cursor-pointer select-none">
            <input type="checkbox" checked={draft.is_favorite} onChange={(e) => set('is_favorite', e.target.checked)} className="accent-amber-500" />
            <Star size={15} className="text-amber-500" /> Marcar como favorito
          </label>
        </ModalBody>

        <ModalFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => save().then(() => onClose())}>Guardar</Button>
          <Button variant="default" onClick={handleSaveAndCreateAppointment}>
            <Calendar size={14} className="mr-1" /> Guardar y crear cita
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}