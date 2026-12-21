-- Terravi Farms Management System: who can see and change what.
-- Rules live in the database, so they hold even if someone bypasses the screens.

do $$ declare t text; begin
  foreach t in array array['profiles','settings','blocks','rooms','user_blocks','flocks','daily_bird_records','items','item_movements',
    'treatments','collection_slots','egg_collections','egg_sizes','egg_prices','egg_gradings','egg_adjustments','customers','sales',
    'sale_items','payments','water_tanks','tank_readings','day_closings','alert_acks','audit_log'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop; end $$;

revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to authenticated, service_role;
-- Internal functions are not callable from outside.
revoke execute on function public.handle_new_user(), public.check_entry_date(date, boolean, uuid, text) from authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- Nothing is ever deleted by a signed-in user. (user_blocks is only an assignment list.)
grant insert, update on public.rooms, public.blocks, public.flocks, public.items, public.customers, public.egg_prices, public.egg_sizes,
  public.water_tanks, public.collection_slots, public.daily_bird_records, public.egg_collections to authenticated;
grant insert on public.treatments, public.item_movements, public.egg_gradings, public.egg_adjustments, public.tank_readings, public.alert_acks to authenticated;
grant update on public.settings, public.profiles to authenticated;
grant insert, delete on public.user_blocks to authenticated;

-- ---------------------------------------------------------------- read
create policy "own profile"        on public.profiles for select to authenticated using (id = (select auth.uid()) or (select public.app_role()) is not null);
create policy "staff read"         on public.settings for select to authenticated using ((select public.app_role()) is not null);
create policy "staff read"         on public.blocks   for select to authenticated using ((select public.app_role()) is not null);
create policy "staff read"         on public.rooms    for select to authenticated using ((select public.app_role()) is not null);
create policy "staff read"         on public.flocks   for select to authenticated using ((select public.app_role()) is not null);
create policy "staff read"         on public.collection_slots for select to authenticated using ((select public.app_role()) is not null);
create policy "staff read"         on public.egg_sizes for select to authenticated using ((select public.app_role()) is not null);
create policy "staff read"         on public.egg_collections for select to authenticated using ((select public.app_role()) is not null);
create policy "staff read"         on public.daily_bird_records for select to authenticated using ((select public.app_role()) is not null);
create policy "staff read"         on public.treatments for select to authenticated using ((select public.app_role()) is not null);
create policy "staff read"         on public.items    for select to authenticated using ((select public.app_role()) is not null);
create policy "staff read"         on public.item_movements for select to authenticated using ((select public.app_role()) is not null);
create policy "staff read"         on public.water_tanks for select to authenticated using ((select public.app_role()) is not null);
create policy "staff read"         on public.tank_readings for select to authenticated using ((select public.app_role()) is not null);
create policy "assignments"        on public.user_blocks for select to authenticated using (user_id = (select auth.uid()) or (select public.has_role('admin')));
-- Money, customers and egg stock: every signed-in, switched-on user.
create policy "staff read money" on public.customers       for select to authenticated using ((select public.has_role('admin','staff')));
create policy "staff read money" on public.sales           for select to authenticated using ((select public.has_role('admin','staff')));
create policy "staff read money" on public.sale_items      for select to authenticated using ((select public.has_role('admin','staff')));
create policy "staff read money" on public.payments        for select to authenticated using ((select public.has_role('admin','staff'))
  or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active and p.can_confirm_payments));
create policy "staff read money" on public.egg_prices      for select to authenticated using ((select public.has_role('admin','staff')));
create policy "staff read money" on public.egg_gradings    for select to authenticated using ((select public.has_role('admin','staff')));
create policy "staff read money" on public.egg_adjustments for select to authenticated using ((select public.has_role('admin','staff')));
create policy "staff read money" on public.day_closings    for select to authenticated using ((select public.has_role('admin','staff')));
create policy "staff read money" on public.alert_acks      for select to authenticated using ((select public.app_role()) is not null);
create policy "only the admin sees who changed what" on public.audit_log for select to authenticated using ((select public.has_role('admin')));

-- ---------------------------------------------------------------- write
create policy "staff add" on public.egg_collections for insert to authenticated
  with check ((select public.has_role('admin','staff')) and public.can_use_room(room_id));
create policy "staff correct" on public.egg_collections for update to authenticated
  using ((select public.has_role('admin','staff')) and public.can_use_room(room_id)) with check (true);
create policy "staff add" on public.daily_bird_records for insert to authenticated
  with check ((select public.has_role('admin','staff'))
    and public.can_use_room((select room_id from public.flocks f where f.id = flock_id)));
create policy "staff correct" on public.daily_bird_records for update to authenticated
  using ((select public.has_role('admin','staff'))
    and public.can_use_room((select room_id from public.flocks f where f.id = flock_id))) with check (true);
create policy "add" on public.treatments     for insert to authenticated with check ((select public.has_role('admin','staff')));
create policy "add" on public.tank_readings  for insert to authenticated with check ((select public.has_role('admin','staff')));
create policy "add" on public.item_movements for insert to authenticated
  with check ((select public.has_role('admin')) or ((select public.has_role('staff')) and direction <> 'adjust'));
create policy "add" on public.egg_gradings   for insert to authenticated with check ((select public.has_role('admin','staff')));
create policy "add" on public.egg_adjustments for insert to authenticated with check ((select public.has_role('admin')));
create policy "add" on public.customers      for insert to authenticated
  with check ((select public.has_role('admin')) or ((select public.has_role('staff')) and not credit_allowed and opening_balance = 0 and credit_limit is null));
create policy "admin edits" on public.customers for update to authenticated using ((select public.has_role('admin')));
create policy "ack" on public.alert_acks for insert to authenticated with check ((select public.has_role('admin')) and acked_by = (select auth.uid()));

create policy "admin edits" on public.settings for update to authenticated using ((select public.has_role('admin')));
create policy "admin edits" on public.profiles for update to authenticated using ((select public.has_role('admin')));
create policy "admin assigns"  on public.user_blocks for insert to authenticated with check ((select public.has_role('admin')));
create policy "admin unassigns" on public.user_blocks for delete to authenticated using ((select public.has_role('admin')));
do $$ declare t text; begin
  foreach t in array array['blocks','rooms','flocks','items','egg_prices','egg_sizes','water_tanks','collection_slots'] loop
    execute format('create policy "admin adds" on public.%I for insert to authenticated with check ((select public.has_role(''admin'')))', t);
    execute format('create policy "admin edits" on public.%I for update to authenticated using ((select public.has_role(''admin'')))', t);
  end loop; end $$;

-- Nobody can remove their own access or change their own job, so the farm always keeps a working admin.
-- Staff change their own name, username and password on the "My account" page, which checks the current password first.
create function public.guard_profile() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if old.id = auth.uid() and (not new.active or new.role <> old.role) then raise exception 'You cannot remove your own access or change your own job.'; end if;
  return new;
end $$;
create trigger profile_guard before update on public.profiles for each row execute function public.guard_profile();
revoke execute on function public.guard_profile() from public, anon, authenticated;

-- ---------------------------------------------------------------- live updates for the manager
alter publication supabase_realtime add table public.egg_collections, public.daily_bird_records, public.treatments,
  public.sales, public.payments, public.egg_gradings, public.egg_adjustments, public.item_movements,
  public.tank_readings, public.day_closings, public.alert_acks;
