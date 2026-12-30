// Na tela Agora: quanto ainda dá para gastar no mês e as dicas que mais importam.
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useFinance } from '@/contexts/FinanceContext';
import { perDayText } from '@/core';
import { isoParts, MONTHS_PT } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import { H2 } from '@/components/Row';
import { AdviceList } from './AdviceList';
import { LooseRow } from './Classify';
import { PlanTrio } from './Meters';

const PREVIEW = 2;

export function MonthPlan() {
  const { today, budgetSummary, advice } = useFinance();
  const navigate = useNavigate();
  const { y, m } = isoParts(today);
  const b = useMemo(() => budgetSummary(m, y), [budgetSummary, m, y]);
  const tips = useMemo(() => advice(), [advice]);
  const over = b.leftCents < 0;

  return (
    <section>
      <H2 aside={<Link to="/orcamento" className="font-semibold text-foreground">Ver orçamento</Link>}>{MONTHS_PT[m]} no plano</H2>
      {b.incomeCents > 0 && (
        <>
          <p>
            {over ? 'O dia a dia passou ' : 'Dá para gastar mais '}
            <strong className={cn('whitespace-nowrap font-bold', over && 'text-bad')}>{formatBRL(Math.abs(b.leftCents))}</strong>
            {over ? ' do que cabia.' : ` no dia a dia${perDayText(b.leftCents, today)}.`}
          </p>
          <PlanTrio b={b} />
        </>
      )}
      <div className="mt-3">
        <LooseRow month={m} year={y} />
        <AdviceList list={tips.slice(0, PREVIEW)} onSave={() => navigate('/orcamento?guardar=1')} />
      </div>
    </section>
  );
}
