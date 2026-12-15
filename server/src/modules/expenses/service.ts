import { fromCents, toCents } from '../../../../shared/fees.js'
import { many, one, type Queryable } from '../../db.js'
import { shiftMonth, todayISO } from '../../lib/dates.js'

export async function nextExpenseNo(db: Queryable) {
  const r = await one<{ n: number }>(`SELECT nextval('expense_no_seq')::int AS n`, [], db)
  return `EXP-${todayISO().slice(0, 4)}-${String(r!.n).padStart(5, '0')}`
}

/** Months (YYYY-MM) from the month of `from` to the month of `to`, inclusive (max 36). */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = []
  for (let m = from.slice(0, 7); m <= to.slice(0, 7) && out.length < 36; m = shiftMonth(m, 1)) out.push(m)
  return out
}

/**
 * Profit & loss on a cash basis for a date range:
 *   income   = fee payments received (payments.paid_on)
 *   expenses = posted expenses (expenses.expense_date), salaries included
 *   net      = income − expenses
 */
export async function profitSummary(from: string, to: string, db: Queryable) {
  const [income, incomeByMethod, expenseTotals, byCategory, monthlyIncome, monthlyExpense, salaries] = await Promise.all([
    one<{ amount: number; n: number }>(
      `SELECT COALESCE(sum(amount),0) AS amount, count(*)::int AS n FROM payments WHERE paid_on BETWEEN $1 AND $2`,
      [from, to],
      db,
    ),
    many(
      `SELECT method, COALESCE(sum(amount),0) AS amount, count(*)::int AS n FROM payments
        WHERE paid_on BETWEEN $1 AND $2 GROUP BY method ORDER BY amount DESC`,
      [from, to],
      db,
    ),
    one<{ amount: number; n: number }>(
      `SELECT COALESCE(sum(amount),0) AS amount, count(*)::int AS n FROM expenses
        WHERE status = 'posted' AND expense_date BETWEEN $1 AND $2`,
      [from, to],
      db,
    ),
    many(
      `SELECT category, COALESCE(sum(amount),0) AS amount, count(*)::int AS n FROM expenses
        WHERE status = 'posted' AND expense_date BETWEEN $1 AND $2 GROUP BY category ORDER BY amount DESC`,
      [from, to],
      db,
    ),
    many(
      `SELECT to_char(paid_on, 'YYYY-MM') AS month, COALESCE(sum(amount),0) AS amount
         FROM payments WHERE paid_on BETWEEN $1 AND $2 GROUP BY 1`,
      [from, to],
      db,
    ),
    many(
      `SELECT to_char(expense_date, 'YYYY-MM') AS month, COALESCE(sum(amount),0) AS amount
         FROM expenses WHERE status = 'posted' AND expense_date BETWEEN $1 AND $2 GROUP BY 1`,
      [from, to],
      db,
    ),
    many(
      `SELECT st.full_name, st.position, count(e.id)::int AS payments, COALESCE(sum(e.amount),0) AS amount
         FROM expenses e JOIN staff st ON st.id = e.staff_id
        WHERE e.category = 'salary' AND e.status = 'posted' AND e.expense_date BETWEEN $1 AND $2
        GROUP BY st.id ORDER BY amount DESC`,
      [from, to],
      db,
    ),
  ])
  const incomeC = toCents(income!.amount)
  const expenseC = toCents(expenseTotals!.amount)
  const months = monthsBetween(from, to).map((m) => {
    const i = monthlyIncome.find((r) => r.month === m)?.amount ?? 0
    const e = monthlyExpense.find((r) => r.month === m)?.amount ?? 0
    return { month: m, income: i, expenses: e, net: fromCents(toCents(i) - toCents(e)) }
  })
  return {
    from,
    to,
    income: income!.amount,
    receipts: income!.n,
    expenses: expenseTotals!.amount,
    expenseCount: expenseTotals!.n,
    net: fromCents(incomeC - expenseC),
    margin: incomeC ? Math.round(((incomeC - expenseC) / incomeC) * 1000) / 10 : null,
    incomeByMethod,
    byCategory,
    months,
    salaries,
  }
}
