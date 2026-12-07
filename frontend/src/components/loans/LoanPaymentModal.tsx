import React, { useState } from 'react';
import type { Loan } from '../../types/finance';
import { useFinance } from '../../context/FinanceContext';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

interface LoanPaymentModalProps {
  loan: Loan;
  onClose: () => void;
}

export const LoanPaymentModal: React.FC<LoanPaymentModalProps> = ({ loan, onClose }) => {
  const { registerLoanPayment, formatMoney, isCompany } = useFinance();
  const [amount, setAmount] = useState('');
  const [interestAmount, setInterestAmount] = useState('0');
  const [paidAt, setPaidAt] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const total = Number(amount);
  const interest = Number(interestAmount || 0);
  const principal = total - interest;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!Number.isFinite(total) || total <= 0) {
      setError('El monto pagado debe ser mayor que 0.');
      return;
    }
    if (!Number.isFinite(interest) || interest < 0 || interest > total) {
      setError('El interés debe estar entre 0 y el monto total pagado.');
      return;
    }
    if (principal > loan.current_balance) {
      setError('El abono a capital no puede superar el saldo pendiente.');
      return;
    }

    try {
      setSubmitting(true);
      await registerLoanPayment(loan, {
        amount: total,
        interest_amount: interest,
        paid_at: paidAt,
        notes: notes.trim()
      });
      onClose();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'No se pudo registrar el pago.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Registrar pago"
      subtitle={`${loan.name} · saldo pendiente ${formatMoney(loan.current_balance)}`}
    >
      <form className="modal-form" onSubmit={handleSubmit}>
        {error && <div className="form-alert-error" role="alert">{error}</div>}

        <Input
          label="Monto total pagado"
          type="number"
          min="0.01"
          step="0.01"
          placeholder="0.00"
          value={amount}
          onChange={event => setAmount(event.target.value)}
          required
        />
        <Input
          label="Parte correspondiente a intereses"
          type="number"
          min="0"
          step="0.01"
          value={interestAmount}
          onChange={event => setInterestAmount(event.target.value)}
          helperText="Se descontará del saldo solo la parte abonada a capital."
        />
        <Input
          label="Fecha del pago"
          type="date"
          value={paidAt}
          onChange={event => setPaidAt(event.target.value)}
          required
        />
        <div className="loan-payment-breakdown" aria-live="polite">
          <span>Abono a capital</span>
          <strong>{formatMoney(Number.isFinite(principal) ? Math.max(0, principal) : 0)}</strong>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="loan-payment-notes">Notas (opcional)</label>
          <textarea
            id="loan-payment-notes"
            className="form-textarea"
            rows={2}
            maxLength={300}
            value={notes}
            onChange={event => setNotes(event.target.value)}
          />
        </div>
        <p className="loan-payment-hint">
          El pago también se registrará como egreso en las transacciones {isCompany ? 'del negocio' : 'personales'}.
        </p>
        <div className="modal-actions-row">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button type="submit" variant={isCompany ? 'success' : 'primary'} loading={submitting}>
            Guardar pago
          </Button>
        </div>
      </form>
    </Modal>
  );
};
