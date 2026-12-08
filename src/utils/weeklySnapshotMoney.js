// Display projection only: immutable saved payments retain their original history.
export function weeklySnapshotMoney(stored) {
 const sunday = Number(stored.calculation_snapshot?.sunday_carry_amount || 0)
 const round = value => Math.round(value * 100) / 100
 return {bonusAmount:round(Number(stored.bonus_amount || 0)-sunday),finalAmount:round(Number(stored.final_amount || 0)-sunday)}
}
