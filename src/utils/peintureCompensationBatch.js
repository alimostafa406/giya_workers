// One-time, explicitly authorized accounting correction; never an OT source.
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
export function compensationPlan(data, lines) {
 if ((data.runs||[]).some(r=>r.payment_type==='weekly' && r.weekly_period_start===COMPENSATION_WEEK && r.status!=='draft')) throw new Error('Weekly payroll is locked')
 return COMPENSATIONS.map(([code,id,amount])=>{
  const line=lines.find(l=>String(l.worker.id)===id)
  if (!line || String(line.worker.employee_code)!==code || (line.worker.team_name||line.worker.team?.name)!=='Peinture Raghibe' || line.currency!=='CDF') throw new Error('Compensation identity/currency mismatch: '+code)
  const existing=(data.weeklyNetCorrections||[]).find(c=>c.worker_id===id && c.week_start===COMPENSATION_WEEK)
  const done=Number(existing?.amount)===amount && existing?.reason===COMPENSATION_REASON
  if (existing && !done) throw new Error('Existing correction requires review: '+code)
  return {line,amount,done}
 })
}
export async function applyPeintureCompensationBatch({read,calculate,persist,save,requireAdmin}) {
 await requireAdmin()
 let data=await read()
 compensationPlan(data,calculate(data)) // Validate entire batch before first write.
 let added=0,skipped=0
 for (const [,id] of COMPENSATIONS) {
  data=await read()
  const item=compensationPlan(data,calculate(data)).find(p=>p.line.worker.id===id)
  if(item.done){skipped++;continue}
  const run=await persist({paymentType:'weekly',periodStart:COMPENSATION_WEEK,periodEnd:COMPENSATION_END,dueDate:COMPENSATION_END,currency:'CDF',ruleSetId:data.rules.id,lines:[item.line],preserveOtherLines:true})
  const saved=await read()
  const row=saved.payrollLines.find(l=>l.payroll_run_id===run.id && l.worker_id===id)
  if(!row) throw new Error('Saved compensation Draft line missing: '+id)
  await save({lineId:row.id,amount:item.amount,reason:COMPENSATION_REASON,version:0,expectedNet:Number(row.final_amount)})
  added+=item.amount
 }
 return {added,skipped}
}
