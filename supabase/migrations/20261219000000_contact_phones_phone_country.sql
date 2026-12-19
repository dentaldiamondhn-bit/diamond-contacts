-- Stores the dial code (calling code, e.g. '504') alongside each phone number
-- so the contact editor can re-mask the national part with the right country
-- format (ported from diamond-calendar's phone + phone_country split).
--
-- phone_number remains the canonical E.164 value; phone_country is
-- edit/display metadata only. Nullable: rows without a known prefix stay
-- NULL and clients infer the country from the E.164 prefix when editing.

ALTER TABLE public.contact_phones ADD COLUMN IF NOT EXISTS phone_country TEXT;

-- Backfill from the stored E.164 prefix. CASE arms are ordered longest
-- calling code first so '+504...' is read as Honduras, not as '+1...' (USA);
-- '+52...' must not fall through to '+1'. Numbers with no known prefix are
-- left NULL on purpose — guessing Honduras for them would corrupt the mask.
UPDATE public.contact_phones
SET phone_country = CASE
  WHEN phone_number LIKE '+504%' THEN '504'
  WHEN phone_number LIKE '+502%' THEN '502'
  WHEN phone_number LIKE '+503%' THEN '503'
  WHEN phone_number LIKE '+505%' THEN '505'
  WHEN phone_number LIKE '+506%' THEN '506'
  WHEN phone_number LIKE '+507%' THEN '507'
  WHEN phone_number LIKE '+52%'  THEN '52'
  WHEN phone_number LIKE '+34%'  THEN '34'
  WHEN phone_number LIKE '+54%'  THEN '54'
  WHEN phone_number LIKE '+57%'  THEN '57'
  WHEN phone_number LIKE '+1%'   THEN '1'
  ELSE NULL
END
WHERE phone_country IS NULL;