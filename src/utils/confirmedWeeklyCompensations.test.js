import {expect,test,vi} from 'vitest'
import {COMPENSATIONS,COMPENSATION_REASON,withConfirmedCompensations,persistConfirmedCompensations} from './confirmedWeeklyCompensations'
const week='2026-12-07'
const lines=()=>COMPENSATIONS.map(([code,id])=>({worker:{id,employee_code:code,team_name:'Peinture Raghibe'},currency:'CDF',baseAmount:100,attendanceWage:100,overtimeAmount:0,extraDayAmount:0,transportAmount:0,weeklyNetCorrectionAmount:0,finalAmount:100}))
test('all 18 visible immediately without Draft; exact 374000 and unchanged components; no other team/week',()=>{
 const input=lines(),before=JSON.stringify(input),result=withConfirmedCompensations(input,{},week)
 expect(result.reduce((s,l)=>s+l.weeklyNetCorrectionAmount,0)).toBe(374000)
 expect(result.reduce((s,l)=>s+l.finalAmount,0)).toBe(375800)
 expect(result.every(l=>l.confirmedCompensationPending)).toBe(true)
 expect(JSON.stringify(input)).toBe(before)
 expect(withConfirmedCompensations(result,{},week)).toEqual(result)
 expect(withConfirmedCompensations(input,{},'2026-11-30')).toEqual(input)
 const other={...input[0],worker:{...input[0].worker,team_name:'Other'}}
 expect(withConfirmedCompensations([other],{},week)[0]).toBe(other)
})
test('existing saved correction wins, even cancelled or different amount',()=>{
 const l=lines()[0]
 for(const amount of [0,14500,100]) expect(withConfirmedCompensations([l],{weeklyNetCorrections:[{worker_id:l.worker.id,week_start:week,amount}]},week)[0]).toBe(l)
})
test('normal save creates uncorrected Draft first, uses correction RPC, resaves visible values; retry cannot duplicate',async()=>{
 const visible=withConfirmedCompensations(lines(),{},week),entries=[],rows=[]
 const persist=vi.fn(async a=>{rows.splice(0,rows.length,...a.lines.map(l=>({id:l.worker.id,worker_id:l.worker.id,final_amount:l.finalAmount})));return{id:'run'}})
 const save=vi.fn(async a=>{expect(rows.find(r=>r.id===a.lineId).final_amount).toBe(100);expect(a.version).toBe(0);entries.push({worker_id:a.lineId,week_start:week,amount:a.amount,reason:a.reason,currency_code:'CDF'})})
 const deps={persist,readCorrections:async()=>entries,readLines:async()=>rows,save}
 const args={paymentType:'weekly',periodStart:week,lines:visible}
 await persistConfirmedCompensations(args,deps)
 expect(persist.mock.calls[0][0].lines.every(l=>l.weeklyNetCorrectionAmount===0&&l.finalAmount===100)).toBe(true)
 expect(save).toHaveBeenCalledTimes(18)
 expect(entries.reduce((s,e)=>s+e.amount,0)).toBe(374000)
 expect(entries.every(e=>e.reason===COMPENSATION_REASON)).toBe(true)
 expect(rows.reduce((s,r)=>s+r.final_amount,0)).toBe(375800)
 await persistConfirmedCompensations(args,deps)
 expect(save).toHaveBeenCalledTimes(18)
})
test('conflicting correction blocks before writing; unrelated saves unchanged',async()=>{
 const visible=withConfirmedCompensations(lines(),{},week),persist=vi.fn(),save=vi.fn()
 const deps={persist,save,readCorrections:async()=>[{worker_id:visible[0].worker.id,week_start:week,amount:1}]}
 await expect(persistConfirmedCompensations({paymentType:'weekly',periodStart:week,lines:visible},deps)).rejects.toThrow('requires review')
 expect(persist).not.toHaveBeenCalled();expect(save).not.toHaveBeenCalled()
 const args={paymentType:'monthly',lines:lines()};await persistConfirmedCompensations(args,deps);expect(persist).toHaveBeenCalledWith(args)
})
