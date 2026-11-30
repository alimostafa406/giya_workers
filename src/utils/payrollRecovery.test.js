import {expect,it} from 'vitest'
import {applyWeeklyRecovery} from './payrollRecovery'
import {applyPayrollAdjustments} from './payrollCalculations'
import {teamWeeklyReport} from './teamWeeklyReport'
const entry={id:'r',worker_id:'w',source_week_start:'2026-11-23',eligible_from:'2026-11-30',currency_code:'CDF',remaining_amount:30000}
const line={worker:{id:'w',team_id:'changed',is_active:false},currency:'CDF',baseAmount:20000,finalAmount:20000,transportAmount:0,overtimeAmount:0,holidayAmount:0}
it('caps recovery at available weekly pay, preserves partial balance and is idempotent',()=>{
 const original=JSON.stringify(entry),a=applyWeeklyRecovery(line,[entry],'2026-11-30')
 expect(a.finalAmount).toBe(0);expect(a.recoveryAmount).toBe(20000);expect(a.recoveryAllocations).toEqual([{id:'r',amount:20000}])
 expect(applyWeeklyRecovery(a,[entry],'2026-11-30').finalAmount).toBe(0);expect(JSON.stringify(entry)).toBe(original)
 expect(applyWeeklyRecovery({...line,finalAmount:25000},[{...entry,remaining_amount:10000}],'2026-12-07').finalAmount).toBe(15000)
})
it('follows worker, does not deduct historical weeks or another worker/currency, and excludes Sunday from cap',()=>{
 expect(applyWeeklyRecovery(line,[entry],'2026-11-23').recoveryAmount).toBe(0)
 expect(applyWeeklyRecovery({...line,worker:{id:'other'}},[entry],'2026-11-30').finalAmount).toBe(20000)
 expect(applyWeeklyRecovery({...line,currency:'USD'},[entry],'2026-11-30').finalAmount).toBe(20000)
 expect(applyWeeklyRecovery({...line,finalAmount:50000,sundayCarryAmount:30000},[entry],'2026-11-30')).toMatchObject({recoveryAmount:20000,finalAmount:30000})
})
it('reapplies after normal adjustments once and honors other reserved payroll',()=>{
 const a=applyWeeklyRecovery(line,[entry],'2026-11-30')
 expect(applyPayrollAdjustments(a,[{adjustment_type:'bonus',amount:20000}])).toMatchObject({recoveryAmount:30000,finalAmount:10000})
 expect(applyWeeklyRecovery(line,[{...entry,available_amount:5000}],'2026-11-30')).toMatchObject({recoveryAmount:5000,finalAmount:15000})
})
it('frozen report preserves normal wages, explicit recovery and zero net',()=>{
 const r=teamWeeklyReport({workers:[],runs:[{id:'run',payment_type:'weekly',weekly_period_start:'2026-11-30',weekly_period_end:'2026-12-05',status:'paid'}],payrollLines:[{payroll_run_id:'run',worker_id:'w',worker_name_snapshot:'Worker',payment_type_snapshot:'weekly',currency_code_snapshot:'CDF',attendance_period_start:'2026-11-30',attendance_period_end:'2026-12-05',final_amount:0,overtime_hours:0,transport_amount:0,overtime_amount:0,present_days:1,half_days:0,absent_days:5,compensation_snapshot:{overtime_rate_per_hour:0},calculation_snapshot:{recovery_amount:20000},attendance_summary_snapshot:{weekly_payout_source_version:3,payable_overtime_source_version:2,worker_identity_snapshot:{team_id:'team',team_name:'Team'}}}]},'2026-11-30')
 expect(r.lines[0]).toMatchObject({basePay:20000,recoveryAmount:20000,finalAmount:0})
})
