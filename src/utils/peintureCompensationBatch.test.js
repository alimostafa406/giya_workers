import {describe,it,expect,vi} from 'vitest'
import {COMPENSATIONS,COMPENSATION_REASON,compensationPlan,applyPeintureCompensationBatch} from './peintureCompensationBatch'
function fixture(){
 const data={rules:{id:'rules'},runs:[],payrollLines:[],weeklyNetCorrections:[]}
 const lines=COMPENSATIONS.map(([code,id])=>({worker:{id,employee_code:code,team_name:'Peinture Raghibe'},currency:'CDF',finalAmount:40000,attendanceWage:20000,overtimeAmount:0,extraDayAmount:20000,transportAmount:0}))
 const persist=vi.fn(async args=>{expect(args.preserveOtherLines).toBe(true);expect(args.lines).toHaveLength(1);const l=args.lines[0];data.payrollLines.push({id:l.worker.id,worker_id:l.worker.id,payroll_run_id:'run',final_amount:l.finalAmount});return{id:'run'}})
 const save=vi.fn(async args=>{data.weeklyNetCorrections.push({worker_id:args.lineId,week_start:'2026-12-07',amount:args.amount,reason:args.reason});return{}})
 return {data,lines,persist,save,read:async()=>data,calculate:()=>lines,requireAdmin:vi.fn(async()=>{})}
}
describe('confirmed Peinture compensation batch',()=>{
 it('uses exactly 18 canonical Draft lines and correction RPC inputs; retry writes nothing',async()=>{
  const f=fixture(),before=JSON.stringify(f.lines)
  expect(await applyPeintureCompensationBatch(f)).toEqual({added:374000,skipped:0})
  expect(f.persist).toHaveBeenCalledTimes(18);expect(f.save).toHaveBeenCalledTimes(18)
  expect(f.save.mock.calls.every(([a])=>a.version===0&&a.expectedNet===40000&&a.reason===COMPENSATION_REASON)).toBe(true)
  expect(JSON.stringify(f.lines)).toBe(before)
  expect(await applyPeintureCompensationBatch(f)).toEqual({added:0,skipped:18})
  expect(f.save).toHaveBeenCalledTimes(18)
 })
 it('preflights all identities and existing conflicts before writes',async()=>{
  const f=fixture();f.lines[17].worker.team_name='Other team'
  await expect(applyPeintureCompensationBatch(f)).rejects.toThrow('mismatch');expect(f.persist).not.toHaveBeenCalled()
  f.lines[17].worker.team_name='Peinture Raghibe';f.data.weeklyNetCorrections=[{worker_id:f.lines[0].worker.id,week_start:'2026-12-07',amount:1,reason:'other'}]
  expect(()=>compensationPlan(f.data,f.lines)).toThrow('requires review')
 })
 it('resumes partial success without duplicating and blocks locked payroll/auth failures',async()=>{
  const f=fixture();let count=0;const original=f.save
  f.save=vi.fn(async a=>{if(++count===4)throw Error('network');return original(a)})
  await expect(applyPeintureCompensationBatch(f)).rejects.toThrow('network')
  f.save=original;expect(await applyPeintureCompensationBatch(f)).toEqual({added:315500,skipped:3})
  f.data.runs=[{payment_type:'weekly',weekly_period_start:'2026-12-07',status:'paid'}]
  expect(()=>compensationPlan(f.data,f.lines)).toThrow('locked')
  f.requireAdmin=async()=>{throw Error('Admin required')};await expect(applyPeintureCompensationBatch(f)).rejects.toThrow('Admin required')
 })
})

