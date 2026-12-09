-- Versato in investimenti nell'anno (netto), per le righe archiviate in storico_annuale
alter table public.storico_annuale add column if not exists versato numeric;
