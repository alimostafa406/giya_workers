import React, {useState} from 'react'
import {formatPayrollMoney} from '../../utils/payrollCurrency'
export default function WeeklyNetCorrectionEditor({line,week,onSave,onClose}) {
 const [amount,setAmount]=useState(String(Math.abs(line.weeklyNetCorrectionAmount||0)))
 const [direction,setDirection]=useState(line.weeklyNetCorrectionAmount<0?-1:1)
 const [reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const base=line.canonicalWeeklyNet ?? (Number(line.finalAmount)-Number(line.weeklyNetCorrectionAmount||0))
 const signed=direction*Number(amount),net=Math.round((base+signed)*100)/100
 const money=n=>formatPayrollMoney(n,{currency:line.currency,paymentType:'weekly'})
 async function save(value) {if(!reason.trim()||!Number.isFinite(value)||base+value<0){setError('يرجى إدخال مبلغ صحيح وسبب؛ الصافي لا يقل عن صفر');return}setBusy(true);try{await onSave(value,reason.trim());onClose()}catch(e){setError(e.message)}finally{setBusy(false)}}
 return <div className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4" role="dialog" aria-modal="true" dir="rtl"><section className="surface-card w-full max-w-md p-4 space-y-3"><h2 className="font-bold">تصحيح صافي القبض</h2><p>{line.worker.full_name} ? {week}</p><p>الصافي المحسوب: {money(base)}</p><p>التصحيح الحالي: {money(line.weeklyNetCorrectionAmount||0)}</p><select className="input-base" aria-label="Direction" value={direction} onChange={e=>setDirection(Number(e.target.value))}><option value="1">إضافة</option><option value="-1">خصم</option></select><input className="input-base" aria-label="Amount" type="number" min="0" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)}/><input className="input-base" aria-label="Reason" placeholder="السبب / ملاحظة" value={reason} onChange={e=>setReason(e.target.value)}/><p>الصافي بعد التصحيح: {money(net)}</p>{error&&<p role="alert">{error}</p>}<div className="flex gap-2"><button className="btn-primary" disabled={busy||net<0} onClick={()=>save(signed)}>حفظ</button><button className="btn-secondary" disabled={busy} onClick={()=>save(0)}>إلغاء التصحيح</button><button className="btn-secondary" disabled={busy} onClick={onClose}>إغلاق</button></div></section></div>
}
