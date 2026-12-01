begin;
create table public.crm_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','consultor')),
  created_at timestamptz not null default now()
);
create table public.crm_contacts (
  id text primary key check (length(id) between 1 and 128),
  data jsonb not null check (jsonb_typeof(data)='object' and data->>'id' is not null and data->>'id'=id and length(trim(coalesce(data->>'name','')))>0),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  phone_key text generated always as (
    case when lower(coalesce(data->>'country','')) in ('brasil','brazil','br') and length(regexp_replace(coalesce(data->>'phone',''),'[^0-9]','','g')) in (10,11)
      then '55'||regexp_replace(coalesce(data->>'phone',''),'[^0-9]','','g')
      else nullif(regexp_replace(coalesce(data->>'phone',''),'[^0-9]','','g'),'') end
  ) stored
);
create unique index crm_contacts_phone_unique on public.crm_contacts(phone_key) where deleted_at is null and phone_key is not null;
create table public.crm_audit (
  id bigint generated always as identity primary key,
  contact_id text not null,
  operation text not null,
  actor uuid,
  created_at timestamptz not null default now(),
  before_data jsonb,
  after_data jsonb
);
alter table public.crm_members enable row level security;
alter table public.crm_contacts enable row level security;
alter table public.crm_audit enable row level security;
revoke all on public.crm_members,public.crm_contacts,public.crm_audit from public,anon,authenticated;
grant select on public.crm_members,public.crm_contacts,public.crm_audit to authenticated;
create policy crm_member_self on public.crm_members for select to authenticated using (user_id=auth.uid());
create policy crm_contact_read on public.crm_contacts for select to authenticated using (exists(select 1 from public.crm_members m where m.user_id=auth.uid()));
create policy crm_audit_read on public.crm_audit for select to authenticated using (exists(select 1 from public.crm_members m where m.user_id=auth.uid() and m.role='admin'));
create function public.crm_touch() returns trigger language plpgsql set search_path='' as $$
begin new.revision:=old.revision+1; new.updated_at:=now(); return new; end; $$;
create trigger crm_contact_touch before update on public.crm_contacts for each row execute function public.crm_touch();
create function public.crm_record_audit() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then insert into public.crm_audit(contact_id,operation,actor,after_data) values(new.id,'insert',auth.uid(),new.data);
 else insert into public.crm_audit(contact_id,operation,actor,before_data,after_data) values(new.id,case when new.deleted_at is not null and old.deleted_at is null then 'archive' else 'update' end,auth.uid(),old.data,new.data);
 end if; return new;
end; $$;
create trigger crm_contact_audit after insert or update on public.crm_contacts for each row execute function public.crm_record_audit();
create function public.crm_apply(p_changes jsonb) returns setof public.crm_contacts language plpgsql security definer set search_path='' as $$
declare item jsonb; rid text; expected bigint; saved public.crm_contacts;
begin
 if auth.uid() is null or not exists(select 1 from public.crm_members where user_id=auth.uid()) then raise exception 'Acesso CRM não autorizado' using errcode='42501'; end if;
 if jsonb_typeof(p_changes) is distinct from 'array' then raise exception 'Lote inválido'; end if;
 if jsonb_array_length(p_changes)>250 then raise exception 'Lote excede 250 registros'; end if;
 for item in select value from jsonb_array_elements(p_changes) loop
  rid:=item->>'id'; expected:=(item->>'expected_revision')::bigint;
  if rid is null or expected is null or expected<0 then raise exception 'ID/revisão inválidos'; end if;
  if item->>'op'='put' then
   if expected=0 then insert into public.crm_contacts(id,data) values(rid,item->'data') returning * into saved;
   else update public.crm_contacts set data=item->'data' where id=rid and revision=expected and deleted_at is null returning * into saved;
    if not found then raise exception 'Conflito de revisão: %',rid using errcode='40001'; end if;
   end if;
  elsif item->>'op'='archive' and expected>0 then
   update public.crm_contacts set deleted_at=now() where id=rid and revision=expected and deleted_at is null returning * into saved;
   if not found then raise exception 'Conflito de revisão: %',rid using errcode='40001'; end if;
  else raise exception 'Operação inválida'; end if;
  return next saved;
 end loop;
end; $$;
revoke all on function public.crm_apply(jsonb),public.crm_touch(),public.crm_record_audit() from public,anon,authenticated;
grant execute on function public.crm_apply(jsonb) to authenticated;
alter publication supabase_realtime add table public.crm_contacts;
commit;
