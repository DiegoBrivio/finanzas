import React, { useState } from 'react';
import { useFinance } from '../../context/FinanceContext';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

interface LoanModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LoanModal: React.FC<LoanModalProps> = ({ isOpen, onClose }) => {
  const { addLoan, currentProfile, isCompany } = useFinance();
  const [name, setName] = useState('');
  const [creditor, setCreditor] = useState('');
  const [originalAmount, setOriginalAmount] = useState('');
  const [currentBalance, setCurrentBalance] = useState('');
  const [annualInterestRate, setAnnualInterestRate] = useState('0');
  const [monthlyPayment, setMonthlyPayment] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [nextPaymentDate, setNextPaymentDate] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setName('');
    setCreditor('');
    setOriginalAmount('');
    setCurrentBalance('');
    setAnnualInterestRate('0');
    setMonthlyPayment('');
    setStartDate(new Date().toISOString().slice(0, 10));
    setNextPaymentDate('');
    setNotes('');
    setError(null);
  };

  const closeModal = () => {
    if (submitting) return;
    resetForm();
    onClose();
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    const original = Number(originalAmount);
    const balance = Number(currentBalance || originalAmount);
    const rate = Number(annualInterestRate);
    const installment = monthlyPayment ? Number(monthlyPayment) : null;

    if (!name.trim() || !creditor.trim()) {
      setError('Completa el nombre del préstamo y la entidad acreedora.');
      return;
    }
    if (!Number.isFinite(original) || original <= 0 || !Number.isFinite(balance) || balance <= 0 || balance > original) {
      setError('El saldo pendiente debe ser mayor que 0 y no superar el monto original.');
      return;
    }
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      setError('Ingresa una tasa anual entre 0 y 100%.');
      return;
    }
    if (installment !== null && (!Number.isFinite(installment) || installment <= 0)) {
      setError('La cuota mensual debe ser mayor que 0.');
      return;
    }

    try {
      setSubmitting(true);
      await addLoan({
        profile_id: currentProfile?.id || '',
        name: name.trim(),
        creditor: creditor.trim(),
        original_amount: original,
        current_balance: balance,
        annual_interest_rate: rate,
        monthly_payment: installment,
        start_date: startDate,
        next_payment_date: nextPaymentDate || null,
        notes: notes.trim()
      });
      resetForm();
      onClose();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'No se pudo guardar el préstamo.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={closeModal}
      title="Registrar deuda o préstamo"
      subtitle={isCompany ? 'Controla una obligación financiera del negocio.' : 'Registra un préstamo personal y su saldo actual.'}
    >
      <form className="modal-form" onSubmit={handleSubmit}>
        {error && <div className="form-alert-error" role="alert">{error}</div>}

        <Input
          label="Nombre del préstamo"
          placeholder="Ej: Préstamo del vehículo"
          value={name}
          onChange={event => setName(event.target.value)}
          required
          maxLength={100}
        />
        <Input
          label={isCompany ? 'Banco o entidad acreedora' : 'Acreedor'}
          placeholder={isCompany ? 'Ej: Banco comercial' : 'Ej: Banco o persona'}
          value={creditor}
          onChange={event => setCreditor(event.target.value)}
          required
          maxLength={100}
        />

        <div className="form-row-2">
          <Input
            label={`Monto original (${currentProfile?.currency || 'USD'})`}
            type="number"
            min="0.01"
            step="0.01"
            value={originalAmount}
            onChange={event => {
              setOriginalAmount(event.target.value);
              if (!currentBalance) setCurrentBalance(event.target.value);
            }}
            required
          />
          <Input
            label="Saldo pendiente"
            type="number"
            min="0.01"
            step="0.01"
            value={currentBalance}
            onChange={event => setCurrentBalance(event.target.value)}
            helperText="Si ya realizaste pagos, indica el saldo actual."
            required
          />
        </div>

        <div className="form-row-2">
          <Input
            label="Interés anual (%)"
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={annualInterestRate}
            onChange={event => setAnnualInterestRate(event.target.value)}
            helperText="Referencia; indica los intereses de cada pago al registrarlo."
          />
          <Input
            label="Cuota mensual (opcional)"
            type="number"
            min="0.01"
            step="0.01"
            placeholder="Ej: 250.00"
            value={monthlyPayment}
            onChange={event => setMonthlyPayment(event.target.value)}
          />
        </div>

        <div className="form-row-2">
          <Input
            label="Fecha de inicio"
            type="date"
            value={startDate}
            onChange={event => setStartDate(event.target.value)}
            required
          />
          <Input
            label="Próximo vencimiento (opcional)"
            type="date"
            value={nextPaymentDate}
            onChange={event => setNextPaymentDate(event.target.value)}
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="loan-notes">Notas (opcional)</label>
          <textarea
            id="loan-notes"
            className="form-textarea"
            rows={2}
            maxLength={500}
            placeholder="Condiciones, número de contrato u otros detalles"
            value={notes}
            onChange={event => setNotes(event.target.value)}
          />
        </div>

        <div className="modal-actions-row">
          <Button type="button" variant="outline" onClick={closeModal} disabled={submitting}>
            Cancelar
          </Button>
          <Button type="submit" variant={isCompany ? 'success' : 'primary'} loading={submitting}>
            Guardar deuda
          </Button>
        </div>
      </form>
    </Modal>
  );
};
