'use client';

import { AlertTriangle, Loader2, Box } from 'lucide-react';
import { formatClock12 } from '@/calendario/rbcAdapter';

interface CubiculoConflict {
  cubiculo: number;
  cubicleName?: string;
  conflictingEvent: {
    patient_name: string;
    dentist?: string;
    start_time: string;
    end_time: string;
  };
  otherCubiculoFree: boolean;
  suggestedCubiculo: number | null;
  suggestedCubicleName?: string | null;
}

interface Props {
  conflict: CubiculoConflict | null;
  open: boolean;
  busy?: boolean;
  onCancel: () => void;
  onSwitchAndSave: () => void;
  onSaveAnyway: () => void;
}

export default function CubicleConflictWarningModal({
  conflict,
  open,
  busy = false,
  onCancel,
  onSwitchAndSave,
  onSaveAnyway,
}: Props) {
  if (!open || !conflict) return null;

  const currentCubiculo = conflict.cubiculo;
  const cubicleName = conflict.cubicleName || `Cubículo ${currentCubiculo}`;
  const suggestedName =
    conflict.suggestedCubicleName ||
    (conflict.suggestedCubiculo !== null ? `Cubículo ${conflict.suggestedCubiculo}` : 'otro cubículo');
  const conflictingEvent = conflict.conflictingEvent;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md bg-white dark:bg-zinc-900 rounded-2xl p-6 shadow-xl">
        <div className="mb-4 flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/15 text-amber-500 dark:text-amber-300">
            <AlertTriangle size={20} />
          </div>
          <div>
            <h3 className="text-lg font-bold text-zinc-800 dark:text-zinc-100">Conflicto de Cubículo</h3>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
              El {cubicleName} ya está ocupado en ese horario.
            </p>
          </div>
        </div>

        <div className="mb-4 p-3 rounded-xl border border-zinc-200/80 bg-zinc-50/80 dark:border-zinc-700/70 dark:bg-zinc-800/60">
          <div className="flex items-center gap-2 mb-2">
            <Box size={14} className="text-zinc-400" />
            <span className="text-sm font-medium text-zinc-700 dark:text-zinc-200">
              Cita en conflicto: {conflictingEvent.patient_name || 'Paciente sin nombre'}
            </span>
          </div>
          <div className="space-y-1 text-sm text-zinc-600 dark:text-zinc-300 pl-6">
            <p>
              <span className="font-medium">Horario:</span>{' '}
              {formatClock12(conflictingEvent.start_time)} - {formatClock12(conflictingEvent.end_time)}
            </p>
            {conflictingEvent.dentist && (
              <p>
                <span className="font-medium">Doctor:</span> {conflictingEvent.dentist}
              </p>
            )}
            <p>
              <span className="font-medium">Cubículo:</span> {cubicleName}
            </p>
          </div>
        </div>

        <p className="mb-5 text-xs text-zinc-400 dark:text-zinc-500">
          {conflict.otherCubiculoFree
            ? `El ${suggestedName} está libre en ese horario. Puedes cambiar automáticamente y guardar.`
            : `No hay otro cubículo libre en ese horario. Debes elegir otro horario o guardar de todos modos.`}
        </p>

        <div className="flex flex-col gap-2">
          {conflict.otherCubiculoFree && conflict.suggestedCubiculo !== null && (
            <button
              onClick={onSwitchAndSave}
              disabled={busy}
              className="inline-flex items-center justify-center rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 px-3 py-2 text-sm font-medium text-white transition-colors"
            >
              {busy && (
                <svg className="animate-spin mr-2 h-4 w-4" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
              )}
              {busy ? 'Cambiando y guardando…' : `Cambiar a ${suggestedName} y guardar`}
            </button>
          )}
          <button
            onClick={onSaveAnyway}
            disabled={busy}
            className="inline-flex items-center justify-center rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/20 disabled:opacity-50 px-3 py-2 text-sm font-medium text-amber-700 dark:text-amber-300 transition-colors"
          >
            {busy ? 'Guardando…' : `Guardar en ${cubicleName} de todos modos`}
          </button>
          <button
            onClick={onCancel}
            disabled={busy}
            className="inline-flex items-center justify-center rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-700 disabled:opacity-50 px-3 py-2 text-sm font-medium text-zinc-700 dark:text-zinc-300 transition-colors"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}
