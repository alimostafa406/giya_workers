import {expect,it} from 'vitest'
import {weeklySnapshotMoney} from './weeklySnapshotMoney'
it('weekly view excludes legacy Sunday carry without rewriting paid snapshot or corrections',()=>{
 const stored={bonus_amount:250,final_amount:975,manual_adjustment_amount:25,calculation_snapshot:{sunday_carry_amount:200,weekly_net_correction_amount:25},attendance_summary_snapshot:{sunday_payments:[{id:'s',amount:200}]}}
 const original=structuredClone(stored)
 expect(weeklySnapshotMoney(stored)).toEqual({bonusAmount:50,finalAmount:775})
 expect(stored).toEqual(original)
})
it('Monday-Saturday amounts remain exact without a Sunday carry',()=>{
 expect(weeklySnapshotMoney({bonus_amount:17500,final_amount:105908.33,calculation_snapshot:{}})).toEqual({bonusAmount:17500,finalAmount:105908.33})
})
