-- 0003: append-only, hash-chained audit log.
create table public.audit_logs (
  id               bigint generated always as identity primary key,
  chain_seq        bigint not null unique,
  occurred_at      timestamptz not null default now(),
  actor_profile_id uuid,
  actor_auth_uid   uuid,
  action           text not null check (char_length(action) between 3 and 100),
  entity_type      text not null,
  entity_id        text,
  details          jsonb not null default '{}'::jsonb,
  prev_hash        text not null,
  row_hash         text not null
);
create index audit_logs_entity_idx on public.audit_logs(entity_type, entity_id);
create index audit_logs_time_idx on public.audit_logs(occurred_at desc);

create or replace function app_private.audit_logs_chain() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_seq bigint; v_prev text;
begin
  perform pg_advisory_xact_lock(hashtext('asb_audit_logs_chain'));
  select l.chain_seq, l.row_hash into v_seq, v_prev from public.audit_logs l order by l.chain_seq desc limit 1;
  new.chain_seq := coalesce(v_seq, 0) + 1;
  new.prev_hash := coalesce(v_prev, repeat('0', 64));
  new.row_hash := encode(extensions.digest(convert_to(
      new.prev_hash || '|' || new.chain_seq::text || '|' || new.occurred_at::text || '|' ||
      coalesce(new.actor_profile_id::text,'') || '|' || new.action || '|' || new.entity_type || '|' ||
      coalesce(new.entity_id,'') || '|' || new.details::text, 'utf8'), 'sha256'), 'hex');
  return new;
end $$;
create trigger trg_audit_chain before insert on public.audit_logs for each row execute function app_private.audit_logs_chain();

create or replace function app_private.audit_logs_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'audit_logs is append-only' using errcode = '42501'; end $$;
create trigger trg_audit_no_update before update or delete on public.audit_logs for each row execute function app_private.audit_logs_immutable();
create trigger trg_audit_no_truncate before truncate on public.audit_logs for each statement execute function app_private.audit_logs_immutable();

revoke all on function app_private.audit_logs_chain(), app_private.audit_logs_immutable() from public;
