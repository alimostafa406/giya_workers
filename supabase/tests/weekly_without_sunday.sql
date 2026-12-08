begin;
do $test$
declare l public.payroll_line;
begin
 l:=jsonb_populate_record(null::public.payroll_line,'{"calculation_snapshot":{"sunday_carry_amount":0},"attendance_summary_snapshot":{"sunday_payments":[]}}');
 if private.weekly_snapshot_has_sunday(l) then raise exception 'Weekly-only snapshot rejected';end if;
 l.calculation_snapshot:='{"sunday_carry_amount":731000}';
 if not private.weekly_snapshot_has_sunday(l) then raise exception 'Sunday money accepted';end if;
 l.calculation_snapshot:='{}';l.attendance_summary_snapshot:='{"sunday_payments":[{"id":"test","amount":731000}]}';
 if not private.weekly_snapshot_has_sunday(l) then raise exception 'Sunday payment link accepted';end if;
end $test$;
rollback;
