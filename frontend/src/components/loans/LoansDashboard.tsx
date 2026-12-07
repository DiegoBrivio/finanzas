import React, { useState } from 'react';
import type { Loan } from '../../types/finance';
import { useFinance } from '../../context/FinanceContext';
import { Card, CardContent } from '../ui/Card';
import { Button } from '../ui/Button';
import { ProgressBar } from '../ui/ProgressBar';
import { Badge } from '../ui/Badge';
import { Icon } from '../ui/Icon';
import { LoanModal } from './LoanModal';
import { LoanPaymentModal } from './LoanPaymentModal';

const formatDate = (date: string) => new Intl.DateTimeFormat('es', {
  day: 'numeric',
  month: 'short',
  year: 'numeric'
}).format(new Date(`${date}T00:00:00`));

export const LoansDashboard: React.FC = () => {
  const { loans, removeLoan, formatMoney, isCompany } = useFinance();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [paymentTarget, setPaymentTarget] = useState<Loan | null>(null);

  const totalOriginal = loans.reduce((total, loan) => total + loan.original_amount, 0);
  const totalOutstanding = loans.reduce((total, loan) => total + loan.current_balance, 0);
  const monthlyCommitment = loans.reduce(
    (total, loan) => total + (loan.current_balance > 0 ? loan.monthly_payment || 0 : 0),
    0
  );
  const activeLoans = loans.filter(loan => loan.current_balance > 0);
  const today = new Date().toISOString().slice(0, 10);
  const overdueLoans = activeLoans.filter(loan => loan.next_payment_date && loan.next_payment_date < today);

  const confirmDelete = async (loan: Loan) => {
    if (!window.confirm(`¿Eliminar "${loan.name}"? Se conservarán los egresos ya registrados en transacciones.`)) return;
    await removeLoan(loan.id);
  };

  return (
    <div className="loans-view">
      <div className="loans-summary-grid">
        <Card className="loan-summary-card">
          <CardContent>
            <span className="stat-box-title">Saldo pendiente total</span>
            <strong className="loan-summary-value">{formatMoney(totalOutstanding)}</strong>
            <span className="stat-box-desc">De {formatMoney(totalOriginal)} originalmente</span>
          </CardContent>
        </Card>
        <Card className="loan-summary-card">
          <CardContent>
            <span className="stat-box-title">Cuotas mensuales registradas</span>
            <strong className="loan-summary-value">{formatMoney(monthlyCommitment)}</strong>
            <span className="stat-box-desc">Suma de cuotas indicadas</span>
          </CardContent>
        </Card>
        <Card className={`loan-summary-card ${overdueLoans.length ? 'loan-summary-alert' : ''}`}>
          <CardContent>
            <span className="stat-box-title">Vencimientos atrasados</span>
            <strong className="loan-summary-value">{overdueLoans.length}</strong>
            <span className="stat-box-desc">
              {overdueLoans.length ? 'Revisa las fechas de pago pendientes' : 'No tienes vencimientos atrasados'}
            </span>
          </CardContent>
        </Card>
      </div>

      <div className="loans-action-bar">
        <div>
          <h2 className="section-title">{isCompany ? 'Deudas y préstamos del negocio' : 'Deudas y préstamos personales'}</h2>
          <p className="section-subtitle">
            Controla saldos, intereses, cuotas y fechas. Cada pago reduce el capital pendiente y se registra como egreso.
          </p>
        </div>
        <Button variant={isCompany ? 'success' : 'primary'} icon="plus" onClick={() => setIsCreateOpen(true)}>
          Registrar deuda
        </Button>
      </div>

      {loans.length === 0 ? (
        <Card>
          <CardContent>
            <div className="empty-state-large">
              <Icon name="credit-card" size={40} />
              <h3>No tienes deudas registradas</h3>
              <p>Agrega un préstamo o una obligación para dar seguimiento al saldo y a sus pagos.</p>
              <Button variant={isCompany ? 'success' : 'primary'} icon="plus" onClick={() => setIsCreateOpen(true)}>
                Registrar primera deuda
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="loans-cards-grid">
          {loans.map(loan => {
            const isPaid = loan.current_balance <= 0;
            const progress = loan.original_amount > 0
              ? Math.min(100, Math.max(0, ((loan.original_amount - loan.current_balance) / loan.original_amount) * 100))
              : 0;
            const isOverdue = !isPaid && Boolean(loan.next_payment_date && loan.next_payment_date < today);

            return (
              <Card key={loan.id} className={`loan-card ${isOverdue ? 'loan-overdue' : ''}`}>
                <CardContent>
                  <div className="loan-card-header">
                    <div className="loan-card-title-wrap">
                      <div className="loan-icon">
                        <Icon name="credit-card" size={19} />
                      </div>
                      <div>
                        <h3 className="loan-card-title">{loan.name}</h3>
                        <span className="loan-creditor">{loan.creditor}</span>
                      </div>
                    </div>
                    <Badge variant={isPaid ? 'success' : isOverdue ? 'danger' : 'info'} size="sm">
                      {isPaid ? 'Pagada' : isOverdue ? 'Vencida' : 'Activa'}
                    </Badge>
                  </div>

                  <div className="loan-balance-row">
                    <div>
                      <span className="amount-label">Saldo pendiente</span>
                      <strong className="loan-balance-value">{formatMoney(loan.current_balance)}</strong>
                    </div>
                    <div className="text-right">
                      <span className="amount-label">Monto original</span>
                      <span className="loan-original-value">{formatMoney(loan.original_amount)}</span>
                    </div>
                  </div>

                  <ProgressBar value={progress} height={9} color={isPaid ? 'success' : isOverdue ? 'danger' : 'primary'} />
                  <div className="loan-progress-caption">{progress.toFixed(0)}% del capital pagado</div>

                  <div className="loan-details-grid">
                    <div>
                      <span className="amount-label">Interés anual</span>
                      <strong>{loan.annual_interest_rate}%</strong>
                    </div>
                    <div>
                      <span className="amount-label">Cuota mensual</span>
                      <strong>{loan.monthly_payment ? formatMoney(loan.monthly_payment) : 'No indicada'}</strong>
                    </div>
                    <div>
                      <span className="amount-label">Próximo vencimiento</span>
                      <strong>{loan.next_payment_date ? formatDate(loan.next_payment_date) : 'No indicado'}</strong>
                    </div>
                  </div>

                  {loan.notes && <p className="loan-notes">{loan.notes}</p>}

                  <div className="loan-card-actions">
                    {!isPaid && (
                      <Button
                        variant={isCompany ? 'success' : 'primary'}
                        size="sm"
                        icon="plus"
                        onClick={() => setPaymentTarget(loan)}
                      >
                        Registrar pago
                      </Button>
                    )}
                    <button
                      type="button"
                      className="loan-delete-btn"
                      aria-label={`Eliminar deuda ${loan.name}`}
                      title="Eliminar deuda"
                      onClick={() => void confirmDelete(loan)}
                    >
                      <Icon name="trash" size={16} />
                    </button>
                  </div>

                  {(loan.payments?.length || 0) > 0 && (
                    <details className="loan-payment-history">
                      <summary>Historial de pagos ({loan.payments?.length})</summary>
                      <div className="loan-payment-list">
                        {loan.payments?.map(payment => (
                          <div className="loan-payment-row" key={payment.id}>
                            <span>{formatDate(payment.paid_at)}</span>
                            <span>Capital {formatMoney(payment.amount - payment.interest_amount)}</span>
                            <span>Interés {formatMoney(payment.interest_amount)}</span>
                            <strong>{formatMoney(payment.amount)}</strong>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <LoanModal isOpen={isCreateOpen} onClose={() => setIsCreateOpen(false)} />
      {paymentTarget && (
        <LoanPaymentModal loan={paymentTarget} onClose={() => setPaymentTarget(null)} />
      )}
    </div>
  );
};
