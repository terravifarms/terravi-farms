-- A sale typed without network is kept on the device and sent later (NFR-07).
-- client_ref: the id the device gives the sale, so a sale sent twice is saved once.
-- p_sale_date: the day the sale was typed, so a sale sent the next morning keeps its own day.
alter table public.sales add column client_ref uuid unique;

drop function public.create_sale(int, text, text, public.sale_purpose, text, text, jsonb, numeric, public.pay_method, text);
create function public.create_sale(p_customer int, p_buyer text, p_collected_by text, p_purpose public.sale_purpose,
  p_purpose_note text, p_note text, p_items jsonb, p_paid numeric default null, p_method public.pay_method default null,
  p_reference text default null, p_client_ref uuid default null, p_sale_date date default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint; it jsonb; v_low numeric; v_high numeric; v_price numeric;
  v_date date := coalesce(p_sale_date, public.farm_today());
begin
  if not public.has_role('admin','staff') then raise exception 'You are not allowed to record sales.'; end if;
  if p_client_ref is not null then
    -- Already saved: the device sent it, but the answer was lost on the way back.
    select id into v_id from public.sales where client_ref = p_client_ref and recorded_by = auth.uid();
    if v_id is not null then return v_id; end if;
  end if;
  perform public.check_entry_date(v_date, false, null, null);
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'Add at least one line of eggs.'; end if;
  if p_purpose in ('gift','farm_expense') and coalesce(trim(p_purpose_note),'') = '' then
    raise exception 'Say what the eggs were given or used for.'; end if;
  insert into public.sales (sale_date, customer_id, buyer_name, collected_by, purpose, purpose_note, note, recorded_by, client_ref)
  values (v_date, p_customer, nullif(trim(p_buyer),''), nullif(trim(p_collected_by),''), p_purpose,
          nullif(trim(p_purpose_note),''), nullif(trim(p_note),''), auth.uid(), p_client_ref) returning id into v_id;
  for it in select * from jsonb_array_elements(p_items) loop
    v_price := case when p_purpose = 'gift' then 0 else (it->>'price')::numeric end;
    -- A clerk cannot sell below the price list of the sale's day; the manager can.
    select low_price, high_price into v_low, v_high from public.egg_prices
      where size_id = (it->>'size_id')::int and effective_from <= v_date order by effective_from desc limit 1;
    if p_purpose = 'sale' and v_price < v_low and not public.has_role('admin') then
      raise exception 'GHS % is below the price list (GHS %). Ask the admin.', v_price, v_low; end if;
    insert into public.sale_items (sale_id, size_id, crates, loose_eggs, bonus_crates, price_per_crate)
    values (v_id, (it->>'size_id')::int, coalesce((it->>'crates')::int,0), coalesce((it->>'loose_eggs')::int,0),
            coalesce((it->>'bonus_crates')::int,0), v_price);
  end loop;
  update public.sales set total_amount = (select case when bool_or(line_total is null) then null else sum(line_total) end
    from public.sale_items where sale_id = v_id) where id = v_id;
  if p_paid > 0 then perform public.record_payment(p_customer, v_id, p_paid, p_method, p_reference); end if;
  -- Cash in hand or an approved credit customer: release at once. MoMo / bank: wait for confirmation.
  begin perform public.release_sale(v_id); exception when raise_exception then null; end;
  return v_id;
end $$;
revoke execute on function public.create_sale(int, text, text, public.sale_purpose, text, text, jsonb, numeric,
  public.pay_method, text, uuid, date) from public, anon;
grant execute on function public.create_sale(int, text, text, public.sale_purpose, text, text, jsonb, numeric,
  public.pay_method, text, uuid, date) to authenticated, service_role;
