// Na tela Agora: quanto ainda dá para gastar no mês, em valor real, e as dicas que mais importam.
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useFinance } from '@/contexts/FinanceContext';
import { availableText } from '@/core';
import { isoParts, MONTHS_PT } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { H2 } from '@/components/Row';
import { AdviceList } from './AdviceList';
import { LooseRow } from './Classify';
import { PlanTrio } from './Meters';

const PREVIEW = 2;

export function MonthPlan() {
  const { today, budgetSummary, available, advice } = useFinance();
  const navigate = useNavigate();
  const { y, m } = isoParts(today);
  const b = useMemo(() => budgetSummary(m, y), [budgetSummary, m, y]);
  const tips = useMemo(() => advice(), [advice]);
  const can = useMemo(() => available(m, y), [available, m, y]);
  const say = can && (can.cashCents !== null || can.planCents !== null) ? availableText(can, today) : null;

  return (
    <section>
      <H2 aside={<Link to="/orcamento" className="font-semibold text-foreground">Ver orçamento</Link>}>{MONTHS_PT[m]} no plano</H2>
      {say && (
        <>
          <p className={cn('text-[20px] font-bold leading-snug', !say.ok && 'text-bad')}>{say.title}</p>
          <p className="mt-1 max-w-[46ch] text-[15px] text-muted-foreground">{say.text}</p>
        </>
      )}
      {b.incomeCents > 0 && <PlanTrio b={b} />}
      <div className="mt-3">
        <LooseRow month={m} year={y} />
        <AdviceList list={tips.slice(0, PREVIEW)} onSave={() => navigate('/orcamento?guardar=1')} />
      </div>
    </section>
  );
}
