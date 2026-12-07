import {it,expect} from 'vitest'
import {sundayReportRows,sundayReportTotals} from './sundayPayroll'
const date='2026-12-06'
function fixture(special=true,eligible=true){return {date,rules:{monthly_working_day_divisor:26},workers:[{id:'any-id',full_name:'Any name',employee_code:'any-code',staff_classification:special?'special_staff':'normal',payment_type:'monthly',payroll_compensation_terms:[{effective_from:'2026-01-01',payment_type:'monthly',monthly_salary:520000,currency_code:'CDF'}]}],sunday_evidence:[{worker_id:'any-id',eligible,punch_count:2,first_punch:'08:38:28',last_punch:'14:07:47',sunday_settings:{pay_model:'sunday_specific',custom:false}}],attendance:[],payments:[],biometricOvertimeReviews:[]}}
it('keeps foreign attendance/incomplete status without fake money or wage warning',()=>{
 for(const eligible of [true,false]){
  const d=fixture(true,eligible),before=JSON.stringify(d),row=sundayReportRows(d,date)[0]
  expect(row).toMatchObject({present:eligible,attendanceOnly:true,amount:null,transportAmount:null,netAmount:null,missingSundayPay:false,canConfirm:false})
  const totals=sundayReportTotals([row]);expect(totals.workers).toBe(1);expect(totals.present).toBe(eligible?1:0);expect(totals.currencies).toEqual({});expect(totals.incompleteWorkers).toBe(0)
  expect(JSON.stringify(d)).toBe(before)
 }
})
it('normal local workers keep existing missing fixed-pay behavior',()=>{
 expect(sundayReportRows(fixture(false),date)[0]).toMatchObject({attendanceOnly:false,missingSundayPay:true,amount:null})
})
it('respects explicit dated Sunday pay and transport configuration',()=>{
 const d=fixture();Object.assign(d.sunday_evidence[0].sunday_settings,{custom:true,sunday_fixed_pay:10000,sunday_transport:2000})
 expect(sundayReportRows(d,date)[0]).toMatchObject({attendanceOnly:false,amount:10000,transportAmount:2000,netAmount:12000})
})
it('preserves historical stored payments',()=>{
 const d=fixture();d.payments=[{worker_id:'any-id',work_date:date,payment_status:'paid',daily_value:10000,multiplier:1,base_amount:10000,amount:10000,currency_code:'CDF'}]
 expect(sundayReportRows(d,date)[0]).toMatchObject({attendanceOnly:false,amount:10000,netAmount:10000})
})
