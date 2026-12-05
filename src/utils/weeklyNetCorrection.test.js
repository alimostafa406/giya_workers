import {describe,it,expect} from 'vitest'
import {applyWeeklyNetCorrection} from './weeklyNetCorrection'
const week='2026-11-30'
const entry=amount=>[{worker_id:'w',week_start:week,amount,currency_code:'CDF',version:1}]
describe('weekly accounting correction',()=>{
 for(const extra of [{baseAmount:100000},{weeklyManualOverrideMinutes:180,overtimeAmount:9000},{extraDayAmount:20000,extraDays:1},{monthlyOvertimeOnly:true,baseAmount:0,transportAmount:20000},{recoveryAmount:10000,recoveryAllocations:[{id:'r',amount:10000}]}]){
  it('preserves source components '+JSON.stringify(extra),()=>{
   const line={worker:{id:'w'},currency:'CDF',finalAmount:50000,...extra};const before=JSON.stringify(line)
   const plus=applyWeeklyNetCorrection(line,entry(25000),week)
   expect(plus.finalAmount).toBe(75000)
   expect(applyWeeklyNetCorrection(plus,entry(25000),week).finalAmount).toBe(75000)
   expect(applyWeeklyNetCorrection(plus,entry(-10000),week).finalAmount).toBe(40000)
   expect(applyWeeklyNetCorrection(plus,entry(0),week).finalAmount).toBe(50000)
   for(const key of Object.keys(extra))expect(plus[key]).toEqual(extra[key])
   expect(JSON.stringify(line)).toBe(before)
  })
 }
 it('scopes worker/week and protects negative changed nets',()=>{
  const line={worker:{id:'w'},currency:'CDF',finalAmount:1000}
  expect(applyWeeklyNetCorrection(line,entry(2000),'2026-12-07').finalAmount).toBe(1000)
  const blocked=applyWeeklyNetCorrection(line,entry(-2000),week)
  expect(blocked.weeklyNetCorrectionBlocked).toBe(true);expect(blocked.finalAmount).toBe(0)
  expect(applyWeeklyNetCorrection(blocked,entry(0),week).finalAmount).toBe(1000)
 })
})
