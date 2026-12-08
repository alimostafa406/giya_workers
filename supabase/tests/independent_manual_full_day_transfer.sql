begin;
do $$
declare clock time;manual text:='manual_transfer_from_biometric_ot';automatic text:='automatic_after_2330';d date:='2026-12-02';
begin
 if private.full_extra_day_source_eligible(automatic,'2026-12-02 23:30:00+01',d,true) then raise exception 'Automatic 23:30:00 qualified';end if;
 if not private.full_extra_day_source_eligible(automatic,'2026-12-02 23:30:01+01',d,true) then raise exception 'Automatic 23:30:01 rejected';end if;
 if not private.full_extra_day_source_eligible(automatic,'2026-12-03 00:10:00+01',d,true) then raise exception 'Canonical next-day tail rejected';end if;
 foreach clock in array array['08:00'::time,'18:00'::time,'20:00'::time,'22:00'::time] loop
  if not private.full_extra_day_source_eligible(manual,(d+clock) at time zone 'Africa/Kinshasa',d,true) then raise exception 'Manual transfer rejected at %',clock;end if;
 end loop;
 if private.full_extra_day_source_eligible(manual,null,d,true) then raise exception 'Missing biometric evidence accepted';end if;
 if private.full_extra_day_source_eligible(manual,'2026-12-02 20:00+01',d,false) then raise exception 'Invalid biometric case accepted';end if;
end $$;
rollback;
