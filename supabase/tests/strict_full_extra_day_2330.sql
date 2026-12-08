begin;
do $$
declare d date:='2026-12-01';
begin
 if private.full_extra_day_checkout_qualifies('2026-12-01 23:29:59+01',d) then raise exception '23:29:59 qualified';end if;
 if private.full_extra_day_checkout_qualifies('2026-12-01 23:30:00+01',d) then raise exception '23:30:00 qualified';end if;
 if not private.full_extra_day_checkout_qualifies('2026-12-01 23:30:01+01',d) then raise exception '23:30:01 did not qualify';end if;
 if not private.full_extra_day_checkout_qualifies('2026-12-01 23:45:00+01',d) then raise exception '23:45 did not qualify';end if;
 if not private.full_extra_day_checkout_qualifies('2026-12-02 00:10:00+01',d) then raise exception 'Canonical next-day tail did not qualify';end if;
 if private.full_extra_day_checkout_qualifies(null,d) then raise exception 'Missing evidence qualified';end if;
end $$;
rollback;
