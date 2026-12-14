
create schema mesa_private;
revoke all on schema mesa_private from public, anon, authenticated;
grant usage on schema mesa_private to anon, authenticated;
create table mesa_private.members(
 seat text primary key check (seat in ('a','b')),
 display_name text not null,
 code_hash bytea unique not null
);
create table mesa_private.entries(
 period text not null,
 item text not null,
 value jsonb not null,
 primary key(period,item)
);
alter table mesa_private.members enable row level security;
alter table mesa_private.entries enable row level security;
revoke all on all tables in schema mesa_private from public, anon, authenticated;
create function mesa_private.mesa_impl(code text, action text, week date, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s text; p text; k text; v jsonb; out jsonb; id text; n text; seed boolean := false;
begin
 if code is null or code !~ '^[0-9a-f]{64}$' then return jsonb_build_object('error','Código privado inválido.'); end if;
 select seat into s from mesa_private.members where code_hash=pg_catalog.sha256(pg_catalog.convert_to(code,'UTF8'));
 if s is null then return jsonb_build_object('error','Código privado inválido.'); end if;
 if week is null or extract(isodow from week)<>1 or week<date '2024-01-01' or week>date '2099-12-31' then return jsonb_build_object('error','Semana inválida.'); end if;
 p:=to_char(week,'YYYY-MM-DD');
 if action='read' then
  select coalesce(jsonb_object_agg(item,value),'{}'::jsonb) into out from mesa_private.entries where period in (p,'global');
  return jsonb_build_object('seat',s,'entries',out,'names',(select jsonb_object_agg(seat,display_name) from mesa_private.members));
 end if;
 if action<>'write' or payload is null or jsonb_typeof(payload)<>'object' or length(payload::text)>4500 then return jsonb_build_object('error','Pedido inválido.'); end if;
 case payload->>'type'
 when 'meal' then
  if coalesce(payload->>'day','') !~ '^[0-6]$' or coalesce(payload->>'slot','') not in ('lunch','dinner') then raise exception 'invalid'; end if;
  k:='meal:'||(payload->>'day')||':'||(payload->>'slot'); seed:=coalesce(payload->>'seed','')='true';
  if payload->>'clear'='true' then v:='null'::jsonb;
  else
   id:=coalesce(payload->>'recipe',''); n:=trim(coalesce(payload->>'title',''));
   if id not in ('coxa','massa','arroz','panados','salsichas','asas','entremeada','omelete','atum','restos','custom') or coalesce(payload->>'servings','') !~ '^([1-9]|1[0-2])$' or length(n)>100 or (id='custom' and n='') then raise exception 'invalid'; end if;
   v:=jsonb_build_object('recipe',id,'title',case when id='custom' then n else '' end,'servings',(payload->>'servings')::int);
  end if;
 when 'budget' then
  if coalesce(payload->>'courses','') !~ '^[0-9]{1,7}$' or coalesce(payload->>'rest','') !~ '^[0-9]{1,7}$' or (payload->>'courses')::int>1000000 or (payload->>'rest')::int>1000000 then raise exception 'invalid'; end if;
  k:='budget'; v:=jsonb_build_object('courses',(payload->>'courses')::int,'rest',(payload->>'rest')::int);
 when 'outing' then
  n:=trim(coalesce(payload->>'name','')); id:=coalesce(payload->>'date','');
  if length(n)>100 or coalesce(payload->>'estimate','') !~ '^[0-9]{1,7}$' or coalesce(payload->>'paid','') !~ '^[0-9]{1,7}$' or (payload->>'estimate')::int>1000000 or (payload->>'paid')::int>1000000 then raise exception 'invalid'; end if;
  if id<>'' and (id !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or id::date not between week and week+6) then raise exception 'invalid'; end if;
  k:='outing'; v:=jsonb_build_object('name',n,'date',id,'estimate',(payload->>'estimate')::int,'paid',(payload->>'paid')::int);
 when 'vote' then
  if coalesce(payload->>'vote','') !~ '^[0-2]$' then raise exception 'invalid'; end if;
  p:='global'; k:='vote:'||s; v:=to_jsonb((payload->>'vote')::int);
 when 'taste' then
  p:='global'; k:='taste:'||s;
  if length(coalesce(payload->>'likes',''))>350 or length(coalesce(payload->>'avoids',''))>350 then raise exception 'invalid'; end if;
  v:=jsonb_build_object('likes',trim(coalesce(payload->>'likes','')),'avoids',trim(coalesce(payload->>'avoids','')));
 when 'shop' then
  id:=coalesce(payload->>'id','');
  if length(id) not between 1 and 190 or coalesce(jsonb_typeof(payload->'checked'),'')<>'boolean' then raise exception 'invalid'; end if;
  if payload->>'cents' is not null and ((payload->>'cents') !~ '^[0-9]{1,7}$' or (payload->>'cents')::int>1000000) then raise exception 'invalid'; end if;
  k:='shop:'||id; v:=jsonb_build_object('checked',(payload->>'checked')::boolean,'cents',(payload->>'cents')::int);
 when 'extra' then
  id:=coalesce(payload->>'id',''); n:=trim(coalesce(payload->>'name',''));
  if id !~ '^x-[a-z0-9-]{1,61}$' then raise exception 'invalid'; end if;
  k:='extra:'||id;
  if payload->>'clear'='true' then v:='null'::jsonb;
  else
   if length(n) not between 1 and 90 or length(coalesce(payload->>'qty',''))>50 then raise exception 'invalid'; end if;
   v:=jsonb_build_object('name',n,'qty',trim(coalesce(payload->>'qty','')));
  end if;
 else return jsonb_build_object('error','Ação inválida.');
 end case;
 insert into mesa_private.entries(period,item,value) values(p,k,v) on conflict(period,item) do update set value=excluded.value where not seed or mesa_private.entries.value='null'::jsonb;
 return jsonb_build_object('ok',true);
exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format or raise_exception then
 return jsonb_build_object('error','Verifica os dados introduzidos.');
end; $$;
revoke all on function mesa_private.mesa_impl(text,text,date,jsonb) from public;
grant execute on function mesa_private.mesa_impl(text,text,date,jsonb) to anon,authenticated;
create function public.mesa_api(access_code text, operation text, week_start date, payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$
select mesa_private.mesa_impl(access_code,operation,week_start,payload)
$$;
revoke all on function public.mesa_api(text,text,date,jsonb) from public;
grant execute on function public.mesa_api(text,text,date,jsonb) to anon,authenticated;
