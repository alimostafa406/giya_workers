import {expect,it} from 'vitest'
import {monthlySalaryGroups,monthlySalaryLines} from './monthlySalary'
import {calculateWeeklyPayoutLine} from './weeklyPayoutLines'
import {monthlyCycle} from './payrollCalculations'
const worker={id:'m',full_name:'Monthly',is_active:true,payment_type:'monthly',payroll_compensation:{id:'term',monthly_salary:650000,currency_code:'CDF',monthly_payroll_cycle_start_date:'2026-09-01',daily_transport_allowance:20000,overtime_rate_per_hour:3500,overtime_start_time:'17:00'},payroll_compensation_terms:[]}
const base=()=>({workers:[structuredClone(worker)],rules:{monthly_working_day_divisor:26,half_day_multiplier:.5},attendance:[],salarySources:{m:'source'}})
const prepared=()=>{const d=base(),g=monthlySalaryGroups(d,'2026-11-15').groups[0];d.attendance=Array.from({length:30},(_,i)=>'2026-11-'+String(i+1).padStart(2,'0')).filter(x=>new Date(x+'T12:00:00Z').getUTCDay()!==0).map(date=>({id:date,worker_id:'m',attendance_date:date,status:'present',check_in:'08:00',check_out:'19:00',attendance_source:'biometric',manual_override:false}));return {d,g}}
it('uses configured anchor and canonical month-end clamping, never inventing a missing period',()=>{
 expect(monthlyCycle('2026-09-01','2026-11-15')).toEqual({start:'2026-11-01',end:'2026-11-30',due:'2026-12-01',day:1})
 expect(monthlyCycle('2026-01-31','2026-02-10').due).toBe('2026-02-28')
 const d=base();d.workers[0].payroll_compensation.monthly_payroll_cycle_start_date=null
 expect(monthlySalaryGroups(d).incomplete).toHaveLength(1);expect(monthlySalaryGroups(d).groups).toHaveLength(0)
})
it('monthly workers only; presence keeps salary, one absence deducts canonical daily wage once',()=>{
 const {d,g}=prepared();d.workers.push({...worker,id:'w',payment_type:'weekly'});d.attendance[0].status='absent'
 const before=JSON.stringify(d),[line]=monthlySalaryLines(d,g,'2026-12-03')
 expect(line).toMatchObject({monthlySalary:650000,dailyValue:25000,absentDays:1,monthlyDeductions:25000,finalAmount:625000,transportAmount:0,overtimeHours:0,overtimeAmount:0})
 expect(monthlySalaryGroups(d,'2026-11-15').groups[0].workers).toHaveLength(1);expect(JSON.stringify(d)).toBe(before)
})
it('reuses configured divisor and existing half-day/medical absence semantics',()=>{
 const {d,g}=prepared();d.rules.monthly_working_day_divisor=20
 d.attendance[0]={...d.attendance[0],status:'absent',attendance_source:'manual',manual_override:true,biometric_sync_metadata:{supervisor_morning_review:{choice:'M',reason:'medical'}}}
 d.attendance[1]={...d.attendance[1],status:'half_day',attendance_source:'manual',manual_override:true,check_out:null}
 expect(monthlySalaryLines(d,g,'2026-12-03')[0]).toMatchObject({dailyValue:32500,medicalDays:1,absentDays:1,halfDays:1,monthlyDeductions:48750,finalAmount:601250})
})
it('FINAL outside work counts without writing attendance; protected A remains a review blocker',()=>{
 const {d,g}=prepared(),date=d.attendance[0].attendance_date;d.attendance.shift()
 d.outsideWorkMovements=[{id:'final',status:'final',work_date:date,outside_work_movement_workers:[{worker_id:'m'}]}]
 expect(monthlySalaryLines(d,g,'2026-12-03')[0]).toMatchObject({outsideDays:1,absentDays:0,finalAmount:650000})
 expect(d.attendance.some(a=>a.attendance_date===date)).toBe(false)
 d.attendance.push({worker_id:'m',attendance_date:date,status:'absent',manual_override:true,attendance_source:'manual'})
 expect(monthlySalaryLines(d,g,'2026-12-03')[0]).toMatchObject({configurationConflict:true,absentDays:1,unresolvedDays:1})
})
it('weekly, double, Sunday and recovery components cannot enter monthly salary; weekly base remains zero',()=>{
 const {d,g}=prepared();d.weeklyOvertimeOverrides=[{worker_id:'m',week_start:'2026-11-23',minutes:120}]
 d.sundayPayments=[{worker_id:'m',work_date:'2026-11-22',amount:50000,currency_code:'CDF',payment_status:'unpaid'}]
 d.extraDayReviews=[{worker_id:'m',work_date:'2026-11-23',status:'approved',source:{qualified:true,fingerprint:'f'},review:{source_fingerprint:'f'},payroll_source:{date:'2026-11-23',amount:25000,extra_days:1,currency:'CDF'}}]
 d.payrollRecoveries=[{id:'r',worker_id:'m',eligible_from:'2026-11-01',source_week_start:'2026-10-26',currency_code:'CDF',remaining_amount:29000}]
 expect(monthlySalaryLines(d,g,'2026-12-03')[0]).toMatchObject({finalAmount:650000,baseAmount:650000,overtimeAmount:0,transportAmount:0,bonusAmount:0,deductionAmount:0})
 expect(calculateWeeklyPayoutLine(d,'2026-11-23',d.workers[0])).toMatchObject({baseAmount:0,attendanceWage:0,monthlySalary:0})
})
