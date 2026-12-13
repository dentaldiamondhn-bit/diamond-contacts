-- Add cubicle assignment for calendar appointments (2 physical cubicles).
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS cubiculo smallint;

ALTER TABLE public.events
  DROP CONSTRAINT IF EXISTS events_cubiculo_check;

ALTER TABLE public.events
  ADD CONSTRAINT events_cubiculo_check
  CHECK (cubiculo IS NULL OR cubiculo IN (1, 2));

COMMENT ON COLUMN public.events.cubiculo IS 'Assigned clinic cubicle (1 or 2). NULL = unassigned.';

CREATE INDEX IF NOT EXISTS idx_events_date_cubiculo_status
  ON public.events (date, cubiculo, status);
