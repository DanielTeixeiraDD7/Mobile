create table mesa_private.accounts (
 seat text primary key references mesa_private.members(seat),
 account_id uuid unique references auth.users(id) on delete set null,
 invite_hash bytea unique,
 invite_until timestamptz not null default (now()+interval '30 days'),
 recovery_hash bytea unique,
 lock_id uuid,
 lock_until timestamptz
);
alter table mesa_private.accounts enable row level security;
revoke all on mesa_private.accounts from public, anon, authenticated;
grant select,update on mesa_private.accounts to service_role;
grant execute on function mesa_private.mesa_seat(text,text,date,jsonb) to service_role;

create function public.mesa_account_data(account_id uuid, operation text, week_start date, payload jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select mesa_private.mesa_seat((select a.seat from mesa_private.accounts a where a.account_id=$1),$2,$3,$4)
$$;
revoke all on function public.mesa_account_data(uuid,text,date,jsonb) from public, anon, authenticated;
grant execute on function public.mesa_account_data(uuid,text,date,jsonb) to service_role;

create function public.mesa_account_gate(action text, purpose text, proof text, lock_token uuid, subject uuid, new_recovery text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare found_seat text; found_id uuid;
begin
 if purpose not in ('setup','reset') or purpose is null or lock_token is null then return null; end if;
 if action='start' then
  if proof is null or proof !~ '^[a-f0-9]{64}$' then return null; end if;
  update mesa_private.accounts as a set lock_id=lock_token,lock_until=statement_timestamp()+interval '2 minutes'
   where (a.lock_until is null or a.lock_until<statement_timestamp())
   and ((purpose='setup' and a.account_id is null and a.invite_until>statement_timestamp() and a.invite_hash=sha256(convert_to(proof,'UTF8'))) or
        (purpose='reset' and a.account_id is not null and a.recovery_hash=sha256(convert_to(proof,'UTF8'))))
   returning a.seat,a.account_id into found_seat,found_id;
  if found_seat is null then return null; end if;
  return jsonb_build_object('seat',found_seat,'account_id',found_id);
 elsif action='abort' then
  update mesa_private.accounts as a set lock_id=null,lock_until=null where a.lock_id=lock_token;
  return jsonb_build_object('ok',found);
 elsif action='finish' then
  if new_recovery is null or new_recovery !~ '^[a-f0-9]{64}$' or subject is null then return null; end if;
  update mesa_private.accounts as a set
   account_id=subject,invite_hash=null,recovery_hash=decode(new_recovery,'hex'),lock_id=null,lock_until=null
   where a.lock_id=lock_token and a.lock_until>statement_timestamp() and
   ((purpose='setup' and a.account_id is null) or (purpose='reset' and a.account_id=subject));
  return jsonb_build_object('ok',found);
 end if;
 return null;
end
$$;
revoke all on function public.mesa_account_gate(text,text,text,uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.mesa_account_gate(text,text,text,uuid,uuid,text) to service_role;

