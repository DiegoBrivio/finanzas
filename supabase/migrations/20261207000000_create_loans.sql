CREATE TABLE IF NOT EXISTS public.loans (
  id text PRIMARY KEY,
  profile_id text NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  creditor text NOT NULL,
  original_amount numeric(14, 2) NOT NULL CHECK (original_amount > 0),
  current_balance numeric(14, 2) NOT NULL CHECK (current_balance >= 0 AND current_balance <= original_amount),
  annual_interest_rate numeric(7, 4) NOT NULL DEFAULT 0 CHECK (annual_interest_rate >= 0 AND annual_interest_rate <= 100),
  monthly_payment numeric(14, 2) CHECK (monthly_payment IS NULL OR monthly_payment > 0),
  start_date date NOT NULL,
  next_payment_date date,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS loans_profile_due_date_idx
  ON public.loans (profile_id, next_payment_date);

CREATE TABLE IF NOT EXISTS public.loan_payments (
  id text PRIMARY KEY,
  loan_id text NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  amount numeric(14, 2) NOT NULL CHECK (amount > 0),
  interest_amount numeric(14, 2) NOT NULL DEFAULT 0 CHECK (interest_amount >= 0 AND interest_amount <= amount),
  paid_at date NOT NULL,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS loan_payments_loan_paid_at_idx
  ON public.loan_payments (loan_id, paid_at DESC);

CREATE OR REPLACE FUNCTION public.register_loan_payment(
  p_loan_id text,
  p_profile_id text,
  p_payment_id text,
  p_amount numeric,
  p_interest_amount numeric,
  p_paid_at date,
  p_notes text,
  p_transaction_id text,
  p_category text,
  p_description text,
  p_account text
)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  selected_loan public.loans%ROWTYPE;
  principal_amount numeric(14, 2);
  updated_balance numeric(14, 2);
  updated_due_date date;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0
    OR p_interest_amount IS NULL OR p_interest_amount < 0 OR p_interest_amount > p_amount
    OR p_paid_at IS NULL THEN
    RAISE EXCEPTION 'El pago, sus intereses o su fecha no son válidos';
  END IF;

  SELECT * INTO selected_loan
  FROM public.loans
  WHERE id = p_loan_id AND profile_id = p_profile_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deuda no encontrada para el perfil';
  END IF;

  principal_amount := p_amount - p_interest_amount;
  IF principal_amount > selected_loan.current_balance THEN
    RAISE EXCEPTION 'El abono a capital supera el saldo pendiente';
  END IF;

  INSERT INTO public.loan_payments (id, loan_id, amount, interest_amount, paid_at, notes)
  VALUES (p_payment_id, p_loan_id, p_amount, p_interest_amount, p_paid_at, COALESCE(p_notes, ''));

  updated_balance := GREATEST(0, selected_loan.current_balance - principal_amount);
  updated_due_date := selected_loan.next_payment_date;
  IF updated_balance = 0 THEN
    updated_due_date := NULL;
  ELSIF updated_due_date IS NOT NULL AND updated_due_date <= p_paid_at THEN
    LOOP
      updated_due_date := (updated_due_date + interval '1 month')::date;
      EXIT WHEN updated_due_date > p_paid_at;
    END LOOP;
  END IF;

  UPDATE public.loans
  SET current_balance = updated_balance,
      next_payment_date = updated_due_date
  WHERE id = p_loan_id;

  INSERT INTO public.transactions (
    id, profile_id, type, category, amount, description, date, status, account, notes
  ) VALUES (
    p_transaction_id, p_profile_id, 'expense', p_category, p_amount,
    p_description, p_paid_at::text, 'completed', p_account, COALESCE(p_notes, '')
  );
END;
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.loans, public.loan_payments TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_loan_payment(
  text, text, text, numeric, numeric, date, text, text, text, text, text
) TO anon, authenticated;
