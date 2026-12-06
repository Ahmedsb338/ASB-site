-- 0026: Shift management: create new shifts, edit, delete (unused only).
-- STATUS: PREPARED LOCALLY. NOT APPLIED. NOT EXECUTED (no Postgres in the authoring sandbox). REQUIRES YOUR EXPLICIT APPROVAL.
-- Exact changes
--  1. rpc_upsert_shift: new parameter p_must_be_new (default false). When true and the code already exists it raises 23505 instead of overwriting (used by "create").
--     Master-only authorization, validation and audit are unchanged. The old 6-argument signature is dropped (same name, no parallel RPC).
--  2. rpc_delete_shift (new): master only. Refuses with SHIFT_IN_USE when any schedule entry, uploaded schedule row, or schedule history row references the shift
--     (assigned or historical). Otherwise deletes the shift definition. Audited. Attendance events are not touched (they reference schedule entries, not shifts).
--  The shift_definitions.code CHECK (the seven fixed codes) is NOT changed: "create" configures one of the seven existing codes. OFF is NOT stored in shift_definitions:
--  it is a leave_status value introduced by 0020 (no start/end times). This migration does not depend on 0020 and 0020 does not touch shift_definitions or these functions.
-- Rollback: drop rpc_delete_shift; restore the 6-argument rpc_upsert_shift from 0012.
drop function if exists public.rpc_upsert_shift(text, text, time, time, integer, boolean);
create or replace function public.rpc_upsert_shift(p_code text, p_name text, p_start time, p_end time, p_break_minutes integer, p_active boolean default true, p_must_be_new boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not app.is_master() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_must_be_new and exists (select 1 from public.shift_definitions d where d.code = p_code) then raise exception 'shift code already exists' using errcode = '23505'; end if;
  insert into public.shift_definitions(code, name, start_time, end_time, break_minutes, active) values (p_code, p_name, p_start, p_end, p_break_minutes, p_active)
  on conflict (code) do update set name = excluded.name, start_time = excluded.start_time, end_time = excluded.end_time, break_minutes = excluded.break_minutes, active = excluded.active, updated_at = now()
  returning id into v;
  perform app_private.write_audit(case when p_must_be_new then 'shift.create' else 'shift.upsert' end, 'shift', v::text, jsonb_build_object('code', p_code, 'start', p_start, 'end', p_end));
  return v;
end $$;

create or replace function public.rpc_delete_shift(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare sd public.shift_definitions%rowtype;
begin
  if not app.is_master() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into sd from public.shift_definitions d where d.code = p_code for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); end if;
  if exists (select 1 from public.schedule_entries e where e.shift_id = sd.id)
     or exists (select 1 from public.schedule_upload_rows r where r.shift_id = sd.id)
     or exists (select 1 from public.schedule_entry_history h where h.shift_id = sd.id or h.new_shift_id = sd.id) then
    return jsonb_build_object('ok', false, 'code', 'SHIFT_IN_USE');
  end if;
  delete from public.shift_definitions where id = sd.id;
  perform app_private.write_audit('shift.delete', 'shift', sd.id::text, jsonb_build_object('code', sd.code));
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.rpc_upsert_shift(text,text,time,time,integer,boolean,boolean), public.rpc_delete_shift(text) from public, anon;
grant execute on function public.rpc_upsert_shift(text,text,time,time,integer,boolean,boolean), public.rpc_delete_shift(text) to authenticated;
