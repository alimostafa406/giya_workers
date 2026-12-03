import './MonthlySalary.css'
import {useEffect,useMemo,useState} from 'react'
import {getMonthlySalarySetup,getMonthlySalaryPeriod} from '../api/monthlySalaryApi'
import {persistPayrollDraftRequest,setWeeklyPayrollRunStatusRequest} from '../api/payrollOperationsApi'
import {monthlySalaryGroups,monthlySalaryLines,storedMonthlySalaryLines} from '../utils/monthlySalary'
import {monthlyDailyValue} from '../utils/payrollCalculations'
import {kinshasaClock} from '../utils/attendanceOperationalGate'
import {formatPayrollMoney} from '../utils/payrollCurrency'
import {getErrorMessage} from '../api/axios'
import {useTranslation} from '../i18n/LanguageContext'
import Modal from '../components/Modal/Modal'
export default function MonthlySalary(){
 const {t,direction}=useTranslation()
 const [setup,setSetup]=useState(null),[data,setData]=useState(null),[reference,setReference]=useState(()=>kinshasaClock().date),[selected,setSelected]=useState(''),[revision,setRevision]=useState(0),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[workerId,setWorkerId]=useState('')
 const today=kinshasaClock().date
 useEffect(()=>{let active=true;setLoading(true);getMonthlySalarySetup().then(s=>{if(active)setSetup(s)}).catch(e=>{if(active)setError(getErrorMessage(e))}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[revision])
 const periods=useMemo(()=>monthlySalaryGroups(setup,reference),[setup,reference])
 const group=periods.groups.find(g=>g.key===selected)||periods.groups[0]
 useEffect(()=>{let active=true;setData(null);setError('');if(!setup||!group)return;setLoading(true);getMonthlySalaryPeriod(setup,group).then(s=>{if(active)setData(s)}).catch(e=>{if(active)setError(getErrorMessage(e))}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[setup,group])
 const calculated=useMemo(()=>data?monthlySalaryLines(data,group,today):[],[data,group,today])
 const run=data?.runs?.[0]
 const lines=run&&run.status!=='draft'?storedMonthlySalaryLines(data,run):calculated
 const worker=lines.find(l=>l.worker.id===workerId)
 const sum=field=>lines.reduce((n,l)=>n+Number(l[field]||0),0)
 const money=(v,currency=group?.currency)=>v==null?'—':formatPayrollMoney(v,{currency,paymentType:'monthly'})
 const locked=run&&run.status!=='draft'
 const unresolved=lines.some(l=>l.unresolvedDays||!Number.isFinite(l.finalAmount)||l.finalAmount<0)
 const act=async status=>{
  if(busy)return
  if(['finalized','paid'].includes(status)&&!window.confirm(t(status==='paid'?'payroll.paidConfirmation':'payroll.finalizedConfirmation',{period:group.start+' → '+group.end,dueDate:group.due,total:money(sum('finalAmount'))})))return
  setBusy(true);setError('')
  try{
   if(status==='save')await persistPayrollDraftRequest({paymentType:'monthly',dueDate:group.due,currency:group.currency,ruleSetId:data.rules.id,lines:calculated})
   else await setWeeklyPayrollRunStatusRequest({runId:run.id,nextStatus:status})
   setRevision(n=>n+1)
  }catch(e){setError(getErrorMessage(e))}finally{setBusy(false)}
 }
 const dayStatus=d=>d.isFuture?'يوم قادم':d.medical?'مرضي (M)':d.outsideWork&&d.status==='present'?'حاضر — عمل خارجي (O)':!d.row?'غير مسجل':({present:'حاضر (P)',absent:'غائب (A)',half_day:'نصف يوم',late:'متأخر',future:'يوم قادم',pending:'قيد المراجعة',not_recorded:'غير مسجل'})[d.status]||d.status
 const headers=['العامل','كود الموظف','الفريق','الراتب الشهري','الأجر اليومي','أيام الحضور','أيام الغياب','مرضي (ضمن الغياب)','أيام العمل الخارجي','خصومات المعاش','إجمالي الراتب الأساسي','صافي المعاش']
 return <section dir={direction} className="monthly-salary-page space-y-3">
  <header className="surface-card p-4"><h1 className="text-xl font-extrabold">المعاش الشهري</h1><p className="text-sm text-(--muted)">الراتب الأساسي بعد خصم الغياب وفق القواعد الحالية. النقل والإضافي والأحد خارج هذا المعاش.</p></header>
  {error&&<p role="alert" className="alert alert--error">{error}</p>}
  <div className="surface-card flex flex-wrap items-end gap-3 p-3">
   <label>تاريخ الفترة<input className="input-base" type="date" value={reference} onChange={e=>{if(e.target.value)setReference(e.target.value)}}/></label>
   <label>الفترة / العملة<select className="input-base" value={group?.key||''} onChange={e=>setSelected(e.target.value)}><option value="" disabled>اختر الفترة</option>{periods.groups.map(g=><option key={g.key} value={g.key}>{g.start} → {g.end} · {g.currency}</option>)}</select></label>
   <label>من<input className="input-base" type="date" value={group?.start||''} readOnly/></label><label>إلى<input className="input-base" type="date" value={group?.end||''} readOnly/></label>
   <span className="status-badge">{run?t('payroll.status'+run.status[0].toUpperCase()+run.status.slice(1)):'مسودة غير محفوظة'}</span>
   {!locked&&<button className="btn-primary" disabled={busy||loading||!calculated.length} onClick={()=>act('save')}>{t('payroll.saveDraft')}</button>}
   {run?.status==='draft'&&<button className="btn-primary" disabled={busy||loading||unresolved||group.end>=today} onClick={()=>act('reviewed')}>{t('payroll.submitForReview')}</button>}
   {run?.status==='reviewed'&&<><button className="btn-secondary" disabled={busy} onClick={()=>act('draft')}>{t('payroll.returnToDraft')}</button><button className="btn-primary" disabled={busy} onClick={()=>act('finalized')}>{t('payroll.finalize')}</button></>}
   {run?.status==='finalized'&&<button className="btn-primary" disabled={busy} onClick={()=>act('paid')}>{t('payroll.markPaid')}</button>}
   <button className="btn-secondary" disabled={busy||loading} onClick={()=>setRevision(n=>n+1)}>{t('common.refresh')}</button>
  </div>
  <p className="text-sm text-(--muted)">الإجماليات للفترة والعملة المختارتين فقط؛ الإعدادات غير المكتملة مستبعدة من الدفع وتظهر أدناه.</p>
  <div className="grid gap-3 sm:grid-cols-4">{[['عدد العمال الشهريين',lines.length],['إجمالي الرواتب الأساسية',money(sum('grossSalary'))],['إجمالي خصم الغياب',money(sum('monthlyDeductions'))],['إجمالي صافي المعاشات',money(sum('finalAmount'))]].map(([label,value])=><div key={label} className="surface-card p-3"><p className="text-xs text-(--muted)">{label}</p><strong dir="ltr">{value}</strong></div>)}</div>
  {loading&&<p role="status">{t('common.loading')}</p>}
  {!!lines.length&&<><p className="text-sm text-(--muted)">الفترة من مرساة الراتب المسجلة. الأيام غير المسجلة والغياب في الفترة المفتوحة حساب مبدئي، ويمنع الاعتماد حتى اكتمال المراجعة.</p><div className="surface-card overflow-x-auto"><table className="w-full text-start text-xs"><thead className="bg-slate-50"><tr>{headers.map(h=><th className="p-2 whitespace-nowrap" key={h}>{h}</th>)}</tr></thead><tbody>{lines.map(l=><tr key={l.worker.id} className="border-t border-(--border)"><td className="p-2"><button className="font-bold text-(--primary) hover:underline" onClick={()=>setWorkerId(l.worker.id)}>{l.worker.full_name}</button>{l.unresolvedDays>0&&<small className="block text-amber-700">يحتاج مراجعة</small>}</td><td>{l.worker.employee_code}</td><td>{l.worker.team_name}</td>{[money(l.monthlySalary,l.currency),money(l.dailyValue,l.currency),l.presentDays,l.absentDays,l.medicalDays,l.outsideDays,money(l.monthlyDeductions,l.currency),money(l.grossSalary,l.currency),money(l.finalAmount,l.currency)].map((v,i)=><td className="p-2 whitespace-nowrap" key={i}><bdi>{v}</bdi></td>)}</tr>)}</tbody><tfoot className="bg-slate-100 font-bold"><tr><th className="p-2" colSpan={3}>إجمالي الفترة</th><td>{money(sum('monthlySalary'))}</td><td>—</td><td>{sum('presentDays')}</td><td>{sum('absentDays')}</td><td>{sum('medicalDays')}</td><td>{sum('outsideDays')}</td><td>{money(sum('monthlyDeductions'))}</td><td>{money(sum('grossSalary'))}</td><td>{money(sum('finalAmount'))}</td></tr></tfoot></table></div></>}
  {!!periods.incomplete.length&&<section className="surface-card p-3"><h2 className="font-bold">إعدادات شهرية غير مكتملة ({periods.incomplete.length})</h2><p className="text-sm">لا تُنشأ فترة افتراضية. يلزم راتب وعملة ومرساة شهرية ومعامل أيام صالح قبل حفظ المعاش.</p><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>{['العامل','الكود','الفريق','الراتب الشهري','الأجر اليومي','مرساة الفترة'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{periods.incomplete.map(w=><tr key={w.id}><td>{w.full_name}</td><td>{w.employee_code}</td><td>{w.team_name}</td><td>{money(w.payroll_compensation?.monthly_salary,w.payroll_compensation?.currency_code)}</td><td>{money(monthlyDailyValue(w.payroll_compensation?.monthly_salary,setup?.rules?.monthly_working_day_divisor),w.payroll_compensation?.currency_code)}</td><td>{w.payroll_compensation?.monthly_payroll_cycle_start_date||'غير محددة'}</td></tr>)}</tbody></table></div></section>}
  <Modal isOpen={Boolean(worker)} title={worker?.worker.full_name||''} onClose={()=>setWorkerId('')}>{worker&&<><p>{worker.cycle.start} → {worker.cycle.end}</p><table className="w-full text-xs"><thead><tr>{['التاريخ','الحضور','المصدر','استحقاق اليوم','خصم الغياب'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{worker.details.map(d=><tr key={d.date}><td>{d.date}</td><td>{dayStatus(d)}{d.conflict&&' — تعارض محمي'}</td><td>{d.row?.attendance_source||d.source||'—'}</td><td>{d.isFuture?'—':d.status==='present'?'نعم':d.status==='half_day'?'جزئي':'لا'}</td><td>{money(d.salaryDeduction,worker.currency)}</td></tr>)}</tbody></table></>}</Modal>
 </section>
}
