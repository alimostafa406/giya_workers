const amount = (value) => Number(value) || 0
export const weeklySummaryNet = line => Math.round((amount(line.finalAmount) - amount(line.sundayCarryAmount)) * 100) / 100
export const weeklyPayrollTeamSummary = (groups = []) => {
  const currencies = new Set()
  const rows = groups.map((group, index) => {
    const byCurrency = {}
    group.lines.forEach((line) => {
      const currency = line.currency || line.term?.currency_code || 'CDF'; currencies.add(currency)
      const current = byCurrency[currency] || { workDayPay: 0, transport: 0, overtime: 0, doubleOvertime: 0, recovery: 0, total: 0 }
      current.workDayPay += amount(line.attendanceWage); current.transport += amount(line.transportAmount); current.overtime += amount(line.overtimeAmount); current.doubleOvertime += amount(line.extraDayAmount); current.recovery += amount(line.weeklyNetCorrectionAmount)-amount(line.recoveryAmount);
      // This summary excludes the separate Sunday ledger; payout lines stay intact.
      current.total += weeklySummaryNet(line); byCurrency[currency] = current
    })
    return { index: index + 1, id: group.id, name: group.name, workers: group.lines.length, byCurrency }
  })
  const totals = rows.reduce((result, row) => { Object.entries(row.byCurrency).forEach(([currency, values]) => { const current = result.byCurrency[currency] || { workDayPay: 0, transport: 0, overtime: 0, doubleOvertime: 0, recovery: 0, total: 0 }; Object.keys(current).forEach((key) => { current[key] += values[key] }); result.byCurrency[currency] = current }); result.workers += row.workers; return result }, { workers: 0, byCurrency: {} })
  return { rows, totals, currencies: [...currencies].sort() }
}
