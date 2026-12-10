import {formatPayrollMoney} from '../../utils/payrollCurrency'
// Read-only presentation: never changes the canonical line or its net.
export function weeklyVisibleAdjustments(line) {
 const n=value=>Number(value)||0, round=value=>Math.round(value*100)/100
 const correction=n(line.weeklyNetCorrectionAmount), recovery=n(line.recoveryAmount), late=n(line.lateDeduction)
 const known=n(line.attendanceWage)+n(line.overtimeAmount)+n(line.extraDayAmount)+n(line.transportAmount)+correction-recovery-late
 return {correction,recovery,late,other:round(n(line.finalAmount)-known),deductions:round(recovery+late)}
}
export const adjustmentColumns=lines=>[
 {key:'correction',label:'\u062a\u0635\u062d\u064a\u062d \u0627\u0644\u0642\u0628\u0636'}, {key:'deductions',label:'\u0627\u0644\u062e\u0635\u0645 / \u0627\u0644\u0627\u0633\u062a\u0631\u062f\u0627\u062f'}, {key:'other',label:'\u062a\u0639\u062f\u064a\u0644\u0627\u062a \u0623\u062e\u0631\u0649'}
].filter(column=>column.key!=='other' || lines.some(line=>weeklyVisibleAdjustments(line)[column.key]!==0 || (column.key==='other' && (line.displayAdjustmentRecords||[]).some(a=>Number(a.amount)!==0))))
export function WeeklyAdjustmentValue({line,column}) {
 const amounts=weeklyVisibleAdjustments(line),value=amounts[column.key]
 const money=amount=>formatPayrollMoney(amount,{currency:line.currency||line.term?.currency_code||'CDF',paymentType:'weekly'})
 const signed=amount=>(amount>0?'+ ':'')+money(amount===0?0:amount)
 const names={bonusAmount:'\u0625\u0636\u0627\u0641\u0629',deductionAmount:'\u062e\u0635\u0645',advanceAmount:'\u0633\u0644\u0641\u0629',otherAmount:'\u062a\u0635\u062d\u064a\u062d \u0622\u062e\u0631',holidayCorrection:'\u062a\u0635\u062d\u064a\u062d \u0639\u0637\u0644\u0629',transportCorrection:'\u062a\u0635\u062d\u064a\u062d \u0627\u0644\u0646\u0642\u0644',overtimeCorrection:'\u062a\u0635\u062d\u064a\u062d \u0627\u0644\u0625\u0636\u0627\u0641\u064a'}
 const details=column.key==='deductions' ? [amounts.recovery&&['\u0627\u0633\u062a\u0631\u062f\u0627\u062f \u0642\u0628\u0636 \u0633\u0627\u0628\u0642',-amounts.recovery],amounts.late&&['\u062e\u0635\u0645 \u0627\u0644\u062a\u0623\u062e\u064a\u0631',-amounts.late]].filter(Boolean)
 : column.key==='correction' ? [[(line.confirmedCompensationPending?'\u062a\u0639\u0648\u064a\u0636 \u0645\u0633\u062a\u062d\u0642 \u0645\u0624\u0643\u062f':line.weeklyNetCorrectionReason)||'\u062a\u0635\u062d\u064a\u062d \u0635\u0627\u0641\u064a \u0627\u0644\u0642\u0628\u0636',value]]
 : line.displayAdjustmentRecords?.length ? line.displayAdjustmentRecords.map(a=>[a.reason||a.adjustment_type,['deduction','advance'].includes(a.adjustment_type)?-Number(a.amount):Number(a.amount)])
 : [['\u062a\u0639\u062f\u064a\u0644\u0627\u062a \u0635\u0627\u0641\u064a \u0627\u0644\u0642\u0628\u0636 \u0627\u0644\u0623\u062e\u0631\u0649',value],...Object.entries(line.adjustmentSummary||{}).filter(([,amount])=>Number(amount)).map(([key,amount])=>[names[key]||key,['deductionAmount','advanceAmount'].includes(key)?-Number(amount):amount])]
 return <div data-payroll-adjustment={column.key}><bdi dir="ltr">{signed(column.key==='deductions'?-value:value)}</bdi>{(value!==0||details.some(([,amount])=>Number(amount)!==0))&&<small data-payroll-adjustment-breakdown>{details.map(([label,amount],index)=><span key={index}>{label}: <bdi dir="ltr">{signed(amount)}</bdi></span>)}</small>}</div>
}
