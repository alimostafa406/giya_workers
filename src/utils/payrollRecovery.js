const cents = value => Math.round((Number(value) || 0) * 100);
export const recoveryLabels={ar:'تصحيح قبض سابق',en:'Previous overpayment recovery',fr:'Correction de paiement antérieur'};
export function applyWeeklyRecovery(line, entries=[], week='') {
 const before=cents(line.finalAmount)+cents(line.recoveryAmount);
 let available=Math.max(0,before-cents(line.sundayCarryAmount)),deducted=0;
 const allocations=[];
 for(const entry of entries.filter(r=>String(r.worker_id)===String(line.worker.id)&&r.eligible_from<=week&&r.currency_code===line.currency).sort((a,b)=>a.source_week_start.localeCompare(b.source_week_start)||a.id.localeCompare(b.id))){
  const amount=Math.min(available,Math.max(0,cents(entry.available_amount??entry.remaining_amount)));
  if(amount){allocations.push({id:entry.id,amount:amount/100});available-=amount;deducted+=amount;}
 }
 return {...line,recoveryContext:{entries,week},recoveryAmount:deducted/100,recoveryAllocations:allocations,
 deductionAmount:(cents(line.deductionAmount)-cents(line.recoveryAmount)+deducted)/100,finalAmount:(before-deducted)/100};
}
