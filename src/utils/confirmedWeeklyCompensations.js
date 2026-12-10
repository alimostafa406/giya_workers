export const COMPENSATION_WEEK = '2026-12-07'
export const COMPENSATION_END = '2026-12-12'
export const COMPENSATION_REASON = 'تعويض نقص قبض الأسبوع 2026-11-30 إلى 2026-12-05 — يوم إضافي مستحق'
export const COMPENSATIONS = [
 ['15','a61cf888-ae97-460b-a14b-bce05901f2dd',14500],
 ['145','21d78f12-8a42-4ab2-9d62-d706522a9af0',22000],
 ['146','a683f61e-5f71-4baf-99a4-90282194f476',22000],
 ['147','46c99403-7f4b-4af5-bc2b-dfe9f1c13869',22000],
 ['149','f907db83-419c-481e-a8b5-67e5a4c4d7f1',22000],
 ['159','cd755a47-2e48-4e7a-8f14-588ffbda4495',22000],
 ['164','adc2b364-84c3-43bc-873e-3ace49ddd802',20000],
 ['165','77f465a8-658a-41e3-b2ee-86fa8c20fed6',17500],
 ['167','dba98c03-d0fc-44fc-a34c-ed214af721f1',17500],
 ['168','2f8b92a2-b3f4-43b7-9cb5-2e445277f9b3',20000],
 ['169','0f296943-2696-40d7-a0e6-0f0ef2f73ccf',20000],
 ['184','b70f369a-8864-47e3-a8bb-5fa134fc81e6',25000],
 ['319','a50384f8-5f3c-4aac-bdc0-bb2fab2eb207',17500],
 ['338','3c67e8c9-93af-446a-ae45-7953f97058ce',25000],
 ['348','d120998d-109f-4f00-b175-13af5397a1bb',20000],
 ['350','7514581e-2dde-4bb2-956e-f4c2c0faeba8',20000],
 ['376','72825018-3daa-43c4-a025-143e9f4fafd4',22000],
 ['382','7c520ca2-28f4-44e5-960f-7f0f1828205d',25000],
]

export function confirmedCompensation(line,week) {
 if(week!==COMPENSATION_WEEK || (line.worker.team_name||line.worker.team?.name)!=='Peinture Raghibe' || line.currency!=='CDF') return null
 return COMPENSATIONS.find(([code,id])=>id===String(line.worker.id)&&code===String(line.worker.employee_code)) || null
}
// Preview entitlements are not paid or persisted decisions. Existing corrections win.
export function withConfirmedCompensations(lines,data,week) {
 return lines.map(line=>{
  const match=confirmedCompensation(line,week)
  if(!match || line.confirmedCompensationPending) return line
  const saved=(data.weeklyNetCorrections||[]).find(c=>String(c.worker_id)===String(line.worker.id)&&c.week_start===week)
  if(saved) return line
  return {...line,confirmedCompensationPending:true,weeklyNetCorrectionAmount:match[2],weeklyNetCorrectionReason:COMPENSATION_REASON,
   finalAmount:Math.round((Number(line.finalAmount)+match[2])*100)/100}
 })
}
// Called only by the normal authenticated Save/Refresh Draft workflow.
export async function persistConfirmedCompensations(args,{persist,readCorrections,readLines,save}) {
 const pending=args.paymentType==='weekly'&&args.periodStart===COMPENSATION_WEEK ? args.lines.filter(l=>l.confirmedCompensationPending) : []
 if(!pending.length) return persist(args)
 const corrections=await readCorrections(COMPENSATION_WEEK)
 const normalized=args.lines.map(line=>{
  if(!line.confirmedCompensationPending) return line
  const match=confirmedCompensation(line,args.periodStart)
  if(!match || Number(line.weeklyNetCorrectionAmount)!==match[2]) throw Error('Confirmed compensation identity/amount mismatch')
  const existing=corrections.find(c=>String(c.worker_id)===String(line.worker.id)&&c.week_start===COMPENSATION_WEEK)
  if(existing && (Number(existing.amount)!==match[2] || existing.reason!==COMPENSATION_REASON || existing.currency_code!=='CDF')) throw Error('Existing correction requires review: '+line.worker.employee_code)
  return {...line,confirmedCompensationPending:false,weeklyNetCorrectionAmount:existing?match[2]:0,
   finalAmount:Math.round((Number(line.finalAmount)-match[2]+(existing?match[2]:0))*100)/100}
 })
 const run=await persist({...args,lines:normalized})
 const saved=await readLines(run.id)
 for(const line of pending) {
  if(corrections.some(c=>String(c.worker_id)===String(line.worker.id)&&c.week_start===COMPENSATION_WEEK)) continue
  const row=saved.find(r=>String(r.worker_id)===String(line.worker.id))
  if(!row) throw Error('Compensation Draft line missing')
  await save({lineId:row.id,amount:confirmedCompensation(line,args.periodStart)[2],reason:COMPENSATION_REASON,version:0,expectedNet:Number(row.final_amount)})
 }
 // Resave the very same visible components after canonical correction records exist.
 return persist({...args,lines:args.lines.map(line=>({...line,confirmedCompensationPending:false}))})
}
