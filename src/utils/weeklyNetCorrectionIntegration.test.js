import {expect,it,vi} from 'vitest'
vi.mock('../lib/supabase',()=>({getSupabaseClient:vi.fn()}))
import {weeklyPayoutLines,assertWeeklyPayoutSnapshotComplete} from './weeklyPayoutLines'
import {teamWeeklyReport} from './teamWeeklyReport'
import {payrollDraftLinePayload} from '../api/payrollOperationsApi'
const week='2026-10-19',end='2026-10-24'
it('weekly/monthly correction survives draft and frozen report without becoming wage or OT',()=>{
 const workers=['weekly','monthly'].map((payment_type,i)=>({id:String(i),full_name:String(i),employee_code:String(i),team_id:'t',team_name:'Team',payment_type,is_active:true,staff_classification:'normal',payroll_compensation:{daily_rate:100,monthly_salary:999999,daily_transport_allowance:60,overtime_rate_per_hour:20,currency_code:'CDF'}}))
 const data={workers,rules:{},holidays:[],runs:[],payrollLines:[],payrollAdjustments:[],attendance:workers.map(w=>({worker_id:w.id,attendance_date:week,status:'present',attendance_day_fraction:1,check_in:'08:00',check_out:'17:00'})),weeklyOvertimeOverrides:workers.map(w=>({worker_id:w.id,minutes:120}))}
 const baseline=weeklyPayoutLines(data,week),oldReport=teamWeeklyReport(data,week)
 const amended={...data,weeklyNetCorrections:workers.map(w=>({worker_id:w.id,week_start:week,amount:1000,currency_code:'CDF',version:1}))}
 const lines=weeklyPayoutLines(amended,week),report=teamWeeklyReport(amended,week)
 lines.forEach((l,i)=>{
  expect(l.finalAmount).toBe(baseline[i].finalAmount+1000)
  expect(l.overtimeAmount).toBe(baseline[i].overtimeAmount)
  expect(l.attendanceWage).toBe(baseline[i].attendanceWage)
  expect(report.lines[i].basePay).toBe(oldReport.lines[i].basePay)
  expect(report.lines[i].finalAmount).toBe(oldReport.lines[i].finalAmount+1000)
 })
 const payload=lines.map(l=>payrollDraftLinePayload('run',l,week,end,end))
 expect(()=>assertWeeklyPayoutSnapshotComplete(payload)).not.toThrow()
 const frozen=teamWeeklyReport({...amended,runs:[{id:'run',payment_type:'weekly',weekly_period_start:week,weekly_period_end:end,status:'finalized'}],payrollLines:payload},week)
 expect(frozen.lines.map(l=>l.finalAmount)).toEqual(report.lines.map(l=>l.finalAmount))
 expect(frozen.lines.map(l=>l.basePay)).toEqual(oldReport.lines.map(l=>l.basePay))
})
