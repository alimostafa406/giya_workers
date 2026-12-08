import {expect,it,vi} from 'vitest'
vi.mock('../lib/supabase',()=>({getSupabaseClient:vi.fn()}))
import {weeklyPayoutLines} from './weeklyPayoutLines'
import {payrollDraftLinePayload} from '../api/payrollOperationsApi'
const week='2026-11-30',dates=['2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-05']
it.each(['weekly','monthly'])('%s payout ignores preceding Sunday payments and preserves Monday-Saturday components',payment_type=>{
 const worker={id:'w',full_name:'Worker',employee_code:'1',team_id:'t',team_name:'Team',is_active:true,staff_classification:'normal',payment_type,payroll_compensation:{daily_rate:100,monthly_salary:2600,daily_transport_allowance:60,overtime_rate_per_hour:20,currency_code:'CDF'}}
 const data={workers:[worker],attendance:dates.map(attendance_date=>({id:attendance_date,worker_id:'w',attendance_date,status:'present',attendance_source:'manual',manual_override:true})),rules:{},weeklyOvertimeOverrides:[{worker_id:'w',week_start:week,minutes:120}],weeklyNetCorrections:[{worker_id:'w',week_start:week,amount:5,currency_code:'CDF'}],payrollRecoveries:[{id:'r',worker_id:'w',eligible_from:week,source_week_start:'2026-11-23',remaining_amount:10,currency_code:'CDF'}]}
 const before=weeklyPayoutLines(data,week),sunday={id:'sunday',worker_id:'w',work_date:'2026-11-29',amount:200,currency_code:'CDF',payment_status:'unpaid',payroll_eligible:true}
 const preserved=structuredClone(sunday),after=weeklyPayoutLines({...data,sundayPayments:[sunday]},week)
 expect(after).toEqual(before);expect(sunday).toEqual(preserved)
 expect(after[0]).toMatchObject({sundayCarryAmount:0,sundayPayments:[],baseAmount:payment_type==='monthly'?0:600,overtimeAmount:40,recoveryAmount:10,weeklyNetCorrectionAmount:5})
 expect(after[0].details.map(d=>d.date)).toEqual(dates)
 const snapshot=payrollDraftLinePayload('run',after[0],week,dates.at(-1),dates.at(-1))
 expect(snapshot.attendance_summary_snapshot.sunday_payments).toBeUndefined();expect(snapshot.calculation_snapshot.sunday_carry_amount).toBeUndefined()
 expect(snapshot.final_amount).toBe(before[0].finalAmount)
})
it('Sunday-only history does not add an inactive worker to a later weekly population',()=>{
 const w={id:'historical',payment_type:'weekly',is_active:false,staff_classification:'normal'}
 expect(weeklyPayoutLines({workers:[w],rules:{},sundayPayments:[{worker_id:w.id,work_date:'2026-11-29',amount:200,currency_code:'CDF',payment_status:'unpaid'}]},week)).toEqual([])
})
