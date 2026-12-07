import { db } from '../db/database.js';
import crypto from 'node:crypto';

const isValidDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const advancePaymentDate = (dueDate, paidAt) => {
  if (!dueDate || dueDate > paidAt) return dueDate;

  let date = new Date(`${dueDate}T00:00:00`);
  const paymentDate = new Date(`${paidAt}T00:00:00`);
  while (date <= paymentDate) {
    const nextMonth = date.getMonth() + 1;
    const lastDayOfNextMonth = new Date(date.getFullYear(), nextMonth + 1, 0).getDate();
    date = new Date(date.getFullYear(), nextMonth, Math.min(date.getDate(), lastDayOfNextMonth));
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const LoanController = {
  getAll: (req, res, query) => {
    const { profileId = 'personal' } = query;
    const loans = db.prepare(`
      SELECT * FROM loans
      WHERE profile_id = ?
      ORDER BY next_payment_date IS NULL, next_payment_date ASC, created_at DESC
    `).all(profileId);

    if (loans.length === 0) {
      return res.json({ success: true, count: 0, data: [] });
    }

    const payments = db.prepare(`
      SELECT p.* FROM loan_payments p
      JOIN loans l ON l.id = p.loan_id
      WHERE l.profile_id = ?
      ORDER BY p.paid_at DESC, p.created_at DESC
    `).all(profileId);
    const paymentsByLoan = new Map();
    for (const payment of payments) {
      const history = paymentsByLoan.get(payment.loan_id) || [];
      history.push(payment);
      paymentsByLoan.set(payment.loan_id, history);
    }

    const enriched = loans.map(loan => ({
      ...loan,
      payments: paymentsByLoan.get(loan.id) || []
    }));
    return res.json({ success: true, count: enriched.length, data: enriched });
  },

  create: (req, res, body) => {
    const {
      profile_id,
      name,
      creditor,
      original_amount,
      current_balance,
      annual_interest_rate = 0,
      monthly_payment = null,
      start_date,
      next_payment_date = null,
      notes = ''
    } = body;

    const original = Number(original_amount);
    const balance = Number(current_balance);
    const rate = Number(annual_interest_rate);
    const monthly = monthly_payment === null || monthly_payment === '' ? null : Number(monthly_payment);

    if (!profile_id || typeof name !== 'string' || !name.trim() ||
      typeof creditor !== 'string' || !creditor.trim() || !start_date) {
      return res.status(400).json({
        success: false,
        message: 'Faltan campos obligatorios: profile_id, name, creditor y start_date'
      });
    }
    if (!Number.isFinite(original) || original <= 0 || !Number.isFinite(balance) || balance <= 0 || balance > original) {
      return res.status(400).json({ success: false, message: 'El saldo pendiente debe ser positivo y no superar el monto original' });
    }
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      return res.status(400).json({ success: false, message: 'La tasa anual debe estar entre 0 y 100%' });
    }
    if (monthly !== null && (!Number.isFinite(monthly) || monthly <= 0)) {
      return res.status(400).json({ success: false, message: 'La cuota mensual debe ser mayor que 0' });
    }
    if (!isValidDate(start_date) || (next_payment_date && !isValidDate(next_payment_date))) {
      return res.status(400).json({ success: false, message: 'La fecha indicada no es válida' });
    }

    const id = `loan-${crypto.randomUUID()}`;
    db.prepare(`
      INSERT INTO loans (
        id, profile_id, name, creditor, original_amount, current_balance,
        annual_interest_rate, monthly_payment, start_date, next_payment_date, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      profile_id,
      name.trim(),
      creditor.trim(),
      original,
      balance,
      rate,
      monthly,
      start_date,
      next_payment_date || null,
      typeof notes === 'string' ? notes.trim() : ''
    );

    const created = db.prepare('SELECT * FROM loans WHERE id = ?').get(id);
    return res.status(201).json({ success: true, message: 'Deuda registrada', data: created });
  },

  registerPayment: (req, res, id, body) => {
    const amount = Number(body.amount);
    const interest = Number(body.interest_amount ?? 0);
    const paidAt = body.paid_at;
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(interest) || interest < 0 || interest > amount) {
      return res.status(400).json({ success: false, message: 'El pago debe ser positivo y el interés no puede superar el total' });
    }
    if (!isValidDate(paidAt)) {
      return res.status(400).json({ success: false, message: 'La fecha del pago no es válida' });
    }

    const loan = db.prepare('SELECT * FROM loans WHERE id = ?').get(id);
    if (!loan) {
      return res.status(404).json({ success: false, message: 'Deuda no encontrada' });
    }
    if (loan.current_balance <= 0) {
      return res.status(400).json({ success: false, message: 'La deuda ya está pagada' });
    }

    const principal = amount - interest;
    if (principal > loan.current_balance + 0.000001) {
      return res.status(400).json({ success: false, message: 'El abono a capital no puede superar el saldo pendiente' });
    }

    const paymentId = `loan-payment-${crypto.randomUUID()}`;
    const transactionId = `tx-loan-${crypto.randomUUID()}`;
    const isCompany = loan.profile_id === 'empresa';
    const category = isCompany ? 'Pago de préstamo empresarial' : 'Pago de deuda';
    const description = `Pago de deuda: ${loan.name} - ${loan.creditor}`;
    const newBalance = Math.max(0, loan.current_balance - principal);
    const nextPaymentDate = newBalance === 0
      ? null
      : advancePaymentDate(loan.next_payment_date, paidAt);

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`
        INSERT INTO loan_payments (id, loan_id, amount, interest_amount, paid_at, notes)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(paymentId, id, amount, interest, paidAt, typeof body.notes === 'string' ? body.notes.trim() : '');

      db.prepare('UPDATE loans SET current_balance = ?, next_payment_date = ? WHERE id = ?')
        .run(newBalance, nextPaymentDate, id);

      db.prepare(`
        INSERT INTO transactions (
          id, profile_id, type, category, amount, description, date, status, account, notes
        ) VALUES (?, ?, 'expense', ?, ?, ?, ?, 'completed', ?, ?)
      `).run(
        transactionId,
        loan.profile_id,
        category,
        amount,
        description,
        paidAt,
        isCompany ? 'Banco Corporativo' : 'Banco Principal',
        typeof body.notes === 'string' ? body.notes.trim() : ''
      );
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }

    const updated = db.prepare('SELECT * FROM loans WHERE id = ?').get(id);
    const payment = db.prepare('SELECT * FROM loan_payments WHERE id = ?').get(paymentId);
    return res.status(201).json({ success: true, message: 'Pago registrado', data: { loan: updated, payment } });
  },

  delete: (req, res, id) => {
    const existing = db.prepare('SELECT id FROM loans WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Deuda no encontrada' });
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('DELETE FROM loan_payments WHERE loan_id = ?').run(id);
      db.prepare('DELETE FROM loans WHERE id = ?').run(id);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return res.json({ success: true, message: 'Deuda eliminada' });
  }
};
