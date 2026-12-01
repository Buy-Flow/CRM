begin;
create table public.crm_allowed_emails(email text primary key, role text not null check(role in ('admin','consultor')));
alter table public.crm_allowed_emails enable row level security;
revoke all on public.crm_allowed_emails from public,anon,authenticated;
-- Administrador: inserir o e-mail autorizado diretamente no banco, nunca neste repositório público.
create function public.crm_claim_membership() returns text language plpgsql security definer set search_path='' as $$
declare approved_role text;
begin
 if auth.uid() is null then raise exception 'Autenticação necessária' using errcode='42501'; end if;
 select a.role into approved_role from auth.users u join public.crm_allowed_emails a on a.email=lower(u.email) where u.id=auth.uid() and u.email_confirmed_at is not null;
 if approved_role is null then raise exception 'E-mail não autorizado ou não confirmado' using errcode='42501'; end if;
 insert into public.crm_members(user_id,role) values(auth.uid(),approved_role) on conflict(user_id) do update set role=excluded.role;
 return approved_role;
end; $$;
revoke all on function public.crm_claim_membership() from public,anon,authenticated;
grant execute on function public.crm_claim_membership() to authenticated;
commit;
