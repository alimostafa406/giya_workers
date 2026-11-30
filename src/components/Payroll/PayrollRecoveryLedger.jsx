import {formatPayrollMoney} from '../../utils/payrollCurrency'
export default function PayrollRecoveryLedger({entries=[]}) {
 if(!entries.length)return null
 const money=v=>formatPayrollMoney(v,{currency:'CDF',paymentType:'weekly'})
 return <details className="surface-card mb-3 p-3" dir="rtl"><summary className="cursor-pointer font-bold">تصحيح قبض الأحد السابق</summary>
 <p className="my-2">إجمالي الزيادة: {money(entries.reduce((s,r)=>s+Number(r.original_amount),0))} · إجمالي المبلغ المتبقي للخصم: {money(entries.reduce((s,r)=>s+Number(r.remaining_amount),0))}</p>
 <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>{['العامل','الفريق','الزيادة التي قبضها','المبلغ المطلوب خصمه','حالة الخصم','أسبوع المصدر','الأسبوع الذي سيخصم منه'].map(x=><th key={x}>{x}</th>)}</tr></thead>
 <tbody>{entries.map(r=><tr key={r.id}><td>{r.worker_name} #{r.employee_code}</td><td>{r.team_name}</td><td>{money(r.original_amount)}</td><td>{money(r.remaining_amount)}</td><td>{r.status==='recovered'?'تم الخصم':r.status==='partial'?'خصم جزئي':'بانتظار الخصم'}</td><td>{r.source_week_start} → {r.source_week_end}</td><td>{r.deductions?.length?r.deductions.map((d,i)=><div key={i}>{d.week_start} → {d.week_end}: {money(d.amount)} · {d.consumed_at?'تم الخصم':'محجوز في المسودة'}</div>):<>أول أسبوع مستحق من {r.eligible_from}</>}</td></tr>)}</tbody></table></div></details>
}
