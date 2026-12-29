-- Open Finance — a fatura do cartão segue o banco: fechamento, vencimento, total e
-- quanto já foi pago vêm da fatura publicada por ele. Enquanto a fatura está aberta
-- (o banco ainda não publicou), total e pagamento antecipado são calculados na importação.
alter table public.card_invoices
  add column if not exists bank_bill_id     text,
  add column if not exists bank_total_cents bigint,
  add column if not exists bank_paid_cents  bigint;

-- bandeira e categoria do cartão (VISA/MASTERCARD, GOLD/BLACK…), pra desenhar o cartão certo
alter table public.bank_accounts
  add column if not exists card_brand text,
  add column if not exists card_level text;
