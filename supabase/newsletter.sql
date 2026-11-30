-- Newsletter da Admin: consenso utente, storico invii, bucket immagini (idempotente)

-- 1) Iscrizione alla newsletter (default: iscritto; l'utente può annullare da Profilo o dal link nella mail)
alter table profili add column if not exists newsletter_attiva boolean not null default true;

-- 2) Storico invii (solo service role: nessuna policy)
create table if not exists newsletter_invii (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  creato_da uuid,
  oggetto text not null,
  corpo text not null,
  destinatari int not null default 0,
  inviati int not null default 0,
  errori int not null default 0,
  stato text not null default 'in_corso'
);
alter table newsletter_invii enable row level security;

-- 3) Bucket pubblico per gli screenshot inseriti nelle newsletter (upload solo via API admin)
insert into storage.buckets (id, name, public)
values ('newsletter', 'newsletter', true)
on conflict (id) do nothing;
