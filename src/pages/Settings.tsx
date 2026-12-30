// Ajustes: uma lista curta, e cada assunto na própria tela (/ajustes/<assunto>).
import type { ComponentType } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { CalendarCheck, CreditCard, HandCoins, Landmark, Send, Tag, User, Users, Wallet, type LucideIcon } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { BankConnections } from '@/components/BankConnections';
import { NavRow } from '@/components/ListRow';
import { PageHeader, PageLoading } from '@/components/PageHeader';
import { H2 } from '@/components/Row';
import { TelegramIntegration } from '@/components/TelegramIntegration';
import { firstName } from '@/components/bank/names';
import { Accounts } from './settings/Accounts';
import { Categories } from './settings/Categories';
import { Months } from './settings/Months';
import { Others } from './settings/Others';
import { People } from './settings/People';
import { ProfilePage } from './settings/ProfilePage';
import { Wallets } from './settings/Wallets';

interface Section { slug: string; label: string; Icon: LucideIcon; Page: ComponentType; /** endereço de quando era tudo abas */ old: string }
const SECTIONS: Record<string, Section[]> = {
  'De onde vêm os dados': [
    { slug: 'bancos', label: 'Bancos conectados', Icon: Landmark, Page: BankConnections, old: 'integrações' },
    { slug: 'contas', label: 'Contas e cartões', Icon: CreditCard, Page: Accounts, old: 'contas' },
    { slug: 'categorias', label: 'Categorias', Icon: Tag, Page: Categories, old: 'categorias' },
    { slug: 'meses', label: 'Fechar meses', Icon: CalendarCheck, Page: Months, old: 'períodos' },
  ],
  'Você e a casa': [
    { slug: 'perfil', label: 'Seu perfil', Icon: User, Page: ProfilePage, old: 'perfil' },
    { slug: 'pessoas', label: 'Pessoas', Icon: Users, Page: People, old: 'membros' },
    { slug: 'outros', label: 'Dinheiro dos outros', Icon: HandCoins, Page: Others, old: 'outros' },
    { slug: 'carteiras', label: 'Carteiras', Icon: Wallet, Page: Wallets, old: 'carteiras' },
    { slug: 'telegram', label: 'Telegram', Icon: Send, Page: TelegramPage, old: 'telegram' },
  ],
};
const ALL = Object.values(SECTIONS).flat();

export default function Settings() {
  const { loading } = useFinance();
  const { assunto } = useParams();
  const [params] = useSearchParams();
  const old = ALL.find((s) => s.old === params.get('tab'));
  if (old) return <Navigate to={`/ajustes/${old.slug}`} replace />;
  if (loading) return <PageLoading />;
  const section = ALL.find((s) => s.slug === assunto);
  if (assunto && !section) return <Navigate to="/ajustes" replace />;
  return (
    <div className="mx-auto lg:max-w-[720px]">
      {section ? <section.Page /> : <Home />}
    </div>
  );
}

function TelegramPage() {
  return <><PageHeader title="Telegram" back="/ajustes" /><TelegramIntegration /></>;
}

function Home() {
  const { accounts, activeCategories, members, otherPeople, periodLocks, profile, wallet, wallets } = useFinance();
  const live = accounts.filter((a) => !a.archived);
  const banks = live.filter((a) => a.bank).length;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const hints: Record<string, string> = {
    bancos: banks > 0 ? `${plural(banks, 'conta ou cartão ligado', 'contas e cartões ligados')}` : 'Conecte para tudo chegar sozinho',
    contas: `${plural(live.filter((a) => a.kind !== 'card').length, 'conta', 'contas')}, ${plural(live.filter((a) => a.kind === 'card').length, 'cartão', 'cartões')}`,
    categorias: `${activeCategories.length} em uso`,
    meses: periodLocks.length > 0 ? plural(periodLocks.length, 'mês fechado', 'meses fechados') : 'Trave o que já conferiu',
    perfil: profile?.name ?? '',
    pessoas: members.map((m) => firstName(m.profile?.name ?? '?')).join(' e '),
    outros: otherPeople.filter((p) => !p.archived).map((p) => p.name).join(' e ') || 'O que passa por aqui e não é seu',
    carteiras: wallets.length > 1 ? `Usando ${wallet?.name}, de ${wallets.length}` : wallet?.name ?? '',
    telegram: 'Lembretes das contas do dia',
  };
  return (
    <>
      <PageHeader title="Ajustes" />
      {Object.entries(SECTIONS).map(([title, items]) => (
        <section key={title}>
          <H2>{title}</H2>
          {items.map((s) => <NavRow key={s.slug} to={`/ajustes/${s.slug}`} Icon={s.Icon} label={s.label} hint={hints[s.slug]} />)}
        </section>
      ))}
    </>
  );
}
