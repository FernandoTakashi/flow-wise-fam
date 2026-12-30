// Bancos conectados (Pluggy Passport). Cada pessoa usa a PRÓPRIA credencial da Pluggy e
// conecta os próprios bancos. Cada conta do banco é ligada a uma conta da carteira e, com
// a data de início, os lançamentos dela passam a vir só do banco.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CircleOff, Plus, RefreshCw } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { BANK_NAME, bankKey } from '@/core';
import { useAccountOption, useAccountTitle } from '@/hooks/use-options';
import { useLast } from '@/hooks/use-last';
import { useToast } from '@/hooks/use-toast';
import { apiFetch } from '@/lib/api';
import { formatFullDate, relativeDay, spDateISO } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import { ConfirmDialog } from './ConfirmDialog';
import { Field } from './Field';
import { Fact, NavRow } from './ListRow';
import { EmptyState, PageHeader } from './PageHeader';
import { RowSelect } from './Picker';
import { Badge, H2 } from './Row';
import { Sheet } from './Sheet';
import { firstName } from './bank/names';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Input } from './ui/input';

interface BankConnection {
  id: string;
  external_item_id: string;
  status: string | null;
  execution_status: string | null;
  consent_expires_at: string | null;
  last_synced_at: string | null;
  error_code: string | null;
  created_by: string | null;
}

interface BankAccount {
  id: string;
  connection_id: string;
  name: string;
  type: 'BANK' | 'CREDIT';
  subtype: string | null;
  number: string | null;
  balance_cents: number | null;
  credit_limit_cents: number | null;
  available_cents: number | null;
  due_date: string | null;
  account_id: string | null;
  import_from: string | null;
  last_import_at: string | null;
}

interface BankState {
  serverConfigured: boolean;
  credsKeyConfigured: boolean;
  myCredentials: { clientIdHint: string; updatedAt: string } | null;
  connections: BankConnection[];
  accounts: BankAccount[];
}

interface ImportSummary {
  created: number; updated: number; deleted: number; errors: string[]; accounts: number;
  fixosLinked?: number; invoicesPaid?: number;
}

type Post = (payload: Record<string, unknown>, okTitle?: string, reloadFinance?: boolean) => Promise<boolean>;

const NONE = '';
const NEW = 'new';
/** com quantos dias de antecedência avisar que a autorização vai vencer */
const WARN_DAYS = 30;

/** Só o que pede alguma ação da pessoa; em dia não precisa dizer nada. */
const PROBLEM: Record<string, string> = {
  UPDATING: 'O banco está sendo lido agora.',
  OUTDATED: 'A última leitura não terminou. Tente atualizar.',
  WAITING_USER_INPUT: 'O banco está esperando uma confirmação sua no Pluggy Passport.',
  LOGIN_ERROR: 'A autorização venceu. Renove no Pluggy Passport.',
};

const daysUntil = (iso: string) => Math.floor((new Date(iso).getTime() - Date.now()) / 86_400_000);
const clock = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
/** "hoje às 21:45", "há 3 dias" */
const readAt = (iso: string, today: string) => {
  const day = spDateISO(new Date(iso));
  return `${relativeDay(day, today)}${day === today ? ` às ${clock(iso)}` : ''}`;
};

function problemOf(c: BankConnection): string | null {
  const days = c.consent_expires_at ? daysUntil(c.consent_expires_at) : null;
  if (c.status && c.status !== 'UPDATED') return PROBLEM[c.status] ?? 'O banco não respondeu direito. Tente atualizar.';
  if (days != null && days <= WARN_DAYS) return days <= 0 ? PROBLEM.LOGIN_ERROR : `A autorização vence em ${days} ${days === 1 ? 'dia' : 'dias'}. Renove no Pluggy Passport.`;
  return null;
}

export function BankConnections() {
  const { walletId, userId, role, today, accounts, memberName, reload } = useFinance();
  const { toast } = useToast();
  const isOwner = role === 'owner';
  const accountTitle = useAccountTitle();

  const [state, setState] = useState<BankState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [connectionId, setConnectionId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!walletId) return;
    try {
      setState(await apiFetch<BankState>(`/bank?wallet=${encodeURIComponent(walletId)}`));
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, [walletId]);

  useEffect(() => { void load(); }, [load]);

  const post: Post = async (payload, okTitle, reloadFinance = false) => {
    if (!walletId) return false;
    setBusy(true);
    try {
      setState(await apiFetch<BankState>('/bank', { method: 'POST', body: JSON.stringify({ walletId, ...payload }) }));
      if (reloadFinance) await reload();
      if (okTitle) toast({ title: okTitle });
      return true;
    } catch (e) {
      toast({ title: 'Não deu certo', description: (e as Error).message, variant: 'destructive' });
      return false;
    } finally { setBusy(false); }
  };

  const runImport = async () => {
    if (!walletId) return;
    setBusy(true);
    try {
      const r = await apiFetch<BankState & { import: ImportSummary }>('/bank', {
        method: 'POST', body: JSON.stringify({ walletId, action: 'import' }),
      });
      setState(r);
      await reload();
      const { created, updated, deleted, errors, fixosLinked = 0, invoicesPaid = 0 } = r.import;
      const count = (n: number, one: string, many: string) => (n > 0 ? `${n} ${n === 1 ? one : many}` : '');
      const news = [
        count(created, 'lançamento novo', 'lançamentos novos'), count(updated, 'atualizado', 'atualizados'), count(deleted, 'retirado pelo banco', 'retirados pelo banco'),
        count(fixosLinked, 'conta fixa resolvida', 'contas fixas resolvidas'), count(invoicesPaid, 'fatura paga', 'faturas pagas'),
      ].filter(Boolean).join(', ');
      toast(errors.length > 0
        ? { title: 'Uma parte não veio', description: errors[0], variant: 'destructive' }
        : { title: 'Tudo em dia com os bancos', description: news || 'Nada mudou desde a última leitura.' });
    } catch (e) {
      toast({ title: 'Não deu certo', description: (e as Error).message, variant: 'destructive' });
    } finally { setBusy(false); }
  };

  const picked = useLast(state?.accounts.find((a) => a.id === accountId) ?? null);
  const link = useLast(state?.connections.find((c) => c.id === connectionId) ?? null);
  const manages = (c?: BankConnection) => !!c && (isOwner || c.created_by === userId);
  const accountOf = (ba: BankAccount) => accounts.find((a) => a.id === ba.account_id);
  const hasCutoff = !!state?.accounts.some((a) => a.account_id && a.import_from);
  const nameOf = (c: BankConnection) => {
    const own = state!.accounts.filter((a) => a.connection_id === c.id);
    const key = own.map(accountOf).flatMap((a) => (a ? [bankKey(a)] : [])).find((k) => k !== 'outro');
    return key ? BANK_NAME[key] : own.find((a) => a.type === 'BANK')?.name ?? own[0]?.name ?? 'Banco';
  };
  const reads = (state?.connections ?? []).map((c) => c.last_synced_at).filter((x): x is string => !!x).sort();

  return (
    <>
      <PageHeader title="Bancos conectados" back="/ajustes" />
      {loadError ? (
        <div className="space-y-4 rounded-[20px] bg-muted p-5">
          <p>Não deu para carregar os bancos: {loadError}</p>
          <Button size="sm" onClick={() => void load()}>Tentar de novo</Button>
        </div>
      ) : !state ? <div className="h-40 animate-pulse rounded-[20px] bg-muted" /> : (
        <>
          {state.connections.length === 0 ? <EmptyState title="Nenhum banco conectado" hint="Conecte o primeiro e as contas, os cartões e os lançamentos chegam sozinhos." /> : (
            <div className="flex items-center justify-between gap-4">
              <p className="text-[15px] text-muted-foreground">O app lê os bancos sozinho.{reads.length > 0 && ` Última vez: ${readAt(reads[reads.length - 1], today)}.`}</p>
              <Button size="sm" className="shrink-0" disabled={busy} onClick={hasCutoff ? runImport : () => post({ action: 'refresh' }, 'Saldos atualizados')}>
                <RefreshCw className={cn('mr-2 h-4 w-4', busy && 'animate-spin')} />{busy ? 'Lendo…' : 'Atualizar'}
              </Button>
            </div>
          )}
          {state.connections.map((c) => {
            const problem = problemOf(c);
            return (
              <section key={c.id}>
                <H2 aside={c.created_by ? (c.created_by === userId ? 'seu' : `de ${firstName(memberName(c.created_by))}`) : undefined}>{nameOf(c)}</H2>
                {problem && <p className="mb-1 mt-2 rounded-[16px] bg-bad/10 p-3.5 text-[15px] font-semibold text-bad">{problem}</p>}
                {state.accounts.filter((a) => a.connection_id === c.id).map((ba) => {
                  const a = accountOf(ba); const card = ba.type === 'CREDIT'; const key = a && bankKey(a);
                  return (
                    <NavRow key={ba.id} onClick={() => setAccountId(ba.id)} label={a ? accountTitle(a.id) : ba.name}
                      badge={<Badge bank={key && key !== 'outro' ? key : undefined} name={ba.name} card={card} />}
                      {...rowHint(ba)} value={formatBRL(ba.balance_cents ?? 0)} />
                  );
                })}
                <Button variant="ghost" size="sm" className="-ml-4 mt-1 text-muted-foreground" onClick={() => setConnectionId(c.id)}>Sobre esta conexão</Button>
              </section>
            );
          })}
          <Button variant={state.connections.length === 0 ? 'default' : 'secondary'} className="mt-8 w-full" onClick={() => setConnecting(true)}><Plus className="mr-2 h-5 w-5" />Conectar um banco</Button>
        </>
      )}

      <Sheet open={!!accountId} onClose={() => setAccountId(null)} title={picked ? accountTitle(picked.account_id) || picked.name : ''}>
        {picked && <AccountDetail key={picked.id} ba={picked} busy={busy} post={post} canManage={manages(state?.connections.find((c) => c.id === picked.connection_id))} />}
      </Sheet>
      <Sheet open={!!connectionId} onClose={() => setConnectionId(null)} title={link && state ? nameOf(link) : ''}>
        {link && (
          <div>
            {link.created_by && <Fact label="De quem" value={memberName(link.created_by)} />}
            <Fact label="Última leitura" value={link.last_synced_at ? readAt(link.last_synced_at, today) : 'ainda não leu'} />
            {link.consent_expires_at && <Fact label="Autorizado até" value={formatFullDate(link.consent_expires_at.slice(0, 10))} />}
            {manages(link) && (
              <ConfirmDialog title="Remover esta conexão?" confirmLabel="Remover" trigger={<Button variant="ghost" disabled={busy} className="mt-5 w-full text-bad">Remover conexão</Button>}
                description="O app para de ler este banco. As contas e os lançamentos que já vieram continuam aqui. Para cortar o acesso no banco, faça isso também no Pluggy Passport."
                onConfirm={async () => { if (await post({ action: 'disconnect', connectionId: link.id }, 'Conexão removida')) setConnectionId(null); }} />
            )}
          </div>
        )}
      </Sheet>
      <Sheet open={connecting} onClose={() => setConnecting(false)} title="Conectar um banco">
        {connecting && state && <Connect state={state} isOwner={isOwner} busy={busy} post={post} onDone={() => setConnecting(false)} />}
      </Sheet>
    </>
  );
}

function rowHint(ba: BankAccount): { hint: string; warn?: boolean } {
  if (!ba.account_id) return { hint: 'Não aparece na carteira' };
  if (!ba.import_from) return { hint: 'Só confere o saldo' };
  const end = ba.number ? `final ${ba.number}` : '';
  if (ba.type === 'CREDIT') return { hint: [end, ba.credit_limit_cents != null && `usados de ${formatBRL(ba.credit_limit_cents)}`].filter(Boolean).join(', ') };
  return { hint: end };
}

/** A que conta da carteira esta conta do banco corresponde, e se o saldo bate. */
function AccountDetail({ ba, canManage, busy, post }: { ba: BankAccount; canManage: boolean; busy: boolean; post: Post }) {
  const { accounts, today, accountBalanceCents } = useFinance();
  const option = useAccountOption();
  const card = ba.type === 'CREDIT';
  const options = useMemo(() => [
    { value: NONE, label: 'Não mostrar na carteira', icon: <CircleOff className="mx-[7px] h-6 w-6 shrink-0" /> },
    { value: NEW, label: `Criar ${card ? 'um cartão' : 'uma conta'} para ela`, icon: <Plus className="mx-[7px] h-6 w-6 shrink-0" /> },
    ...accounts.filter((a) => !a.archived && (a.kind === 'card') === card).map((a) => ({ ...option(a), group: undefined })),
  ], [accounts, card, option]);
  const inApp = ba.account_id && !card ? accountBalanceCents(ba.account_id) : null;
  const differs = inApp != null && ba.balance_cents != null && inApp !== ba.balance_cents;
  const [since, setSince] = useState(`${today.slice(0, 7)}-01`);
  const [clean, setClean] = useState(true);

  return (
    <div>
      <Fact label={card ? 'Limite usado' : 'Saldo no banco'} value={formatBRL(ba.balance_cents ?? 0)} />
      {card && ba.credit_limit_cents != null && <Fact label="Limite" value={formatBRL(ba.credit_limit_cents)} />}
      {inApp != null && <Fact label="Saldo no app" value={differs ? <span className="text-bad">{formatBRL(inApp)}</span> : 'igual'} />}
      <Fact label="Nome no banco" value={ba.number ? `${ba.name}, final ${ba.number}` : ba.name} />
      {ba.import_from && <Fact label="Lançamentos desde" value={formatFullDate(ba.import_from)} />}
      {ba.last_import_at && <Fact label="Lidos" value={readAt(ba.last_import_at, today)} />}
      <RowSelect label="Na carteira" title="Qual conta da carteira é esta?" value={ba.account_id ?? NONE} disabled={!canManage || busy} options={options}
        onChange={(v) => void post({ action: 'link', bankAccountId: ba.id, accountId: v === NONE ? null : v }, v === NONE ? 'Saiu da carteira' : 'Conta ligada ao banco', true)} />
      {canManage && differs && (
        <div className="mt-5 space-y-3 rounded-[20px] bg-muted p-4">
          <p>Os saldos diferem em {formatBRL(Math.abs(ba.balance_cents! - inApp!))}. Pode ser um movimento de hoje que o banco ainda não listou.</p>
          <Button size="sm" disabled={busy} onClick={() => void post({ action: 'alignBalance', bankAccountId: ba.id }, 'Saldo igual ao do banco', true)}>Igualar ao banco</Button>
        </div>
      )}
      {canManage && ba.account_id && !ba.import_from && (
        <div className="mt-5 space-y-4 rounded-[20px] bg-muted p-4">
          <p><span className="font-semibold">Trazer os lançamentos do banco.</span> Hoje esta conta só confere o saldo.</p>
          <Field label="A partir de"><Input type="date" value={since} onChange={(e) => setSince(e.target.value)} className="bg-background" /></Field>
          <label className="flex items-start gap-3 text-[15px]">
            <Checkbox checked={clean} onCheckedChange={(v) => setClean(v === true)} className="mt-0.5" />
            <span>Apagar o que foi lançado à mão nesta conta desde essa data. O banco manda tudo de novo; sem isso, fica em dobro.</span>
          </label>
          <Button size="sm" disabled={busy || !since} onClick={() => void post({ action: 'setCutoff', bankAccountId: ba.id, importFrom: since, deleteManual: clean }, 'Pronto. Toque em Atualizar para trazer os lançamentos', true)}>Trazer do banco</Button>
        </div>
      )}
    </div>
  );
}

const Out = ({ href, children }: { href: string; children: string }) => (
  <a href={href} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-4">{children}</a>
);

/** Dois passos: a chave da Pluggy de quem está vendo (uma vez só) e o banco. */
function Connect({ state, isOwner, busy, post, onDone }: { state: BankState; isOwner: boolean; busy: boolean; post: Post; onDone: () => void }) {
  const usingServer = !state.myCredentials && isOwner && state.serverConfigured;
  const ready = !!state.myCredentials || usingServer;
  const [editing, setEditing] = useState(!ready);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [itemId, setItemId] = useState('');

  const saveKey = async () => {
    if (await post({ action: 'saveCredentials', clientId: clientId.trim(), clientSecret: clientSecret.trim() }, 'Chave guardada')) {
      setClientId(''); setClientSecret(''); setEditing(false);
    }
  };

  if (editing) {
    return (
      <form className="space-y-4 pt-2" onSubmit={(e) => { e.preventDefault(); void saveKey(); }}>
        <p className="text-muted-foreground">Cada pessoa usa a própria chave do Pluggy Passport. Em <Out href="https://passport.pluggy.ai/acesso-api">Acesso via API</Out>, toque em Criar acesso e copie os dois códigos. O secreto só aparece uma vez lá; aqui ele fica guardado cifrado.</p>
        {!state.credsKeyConfigured && <p className="text-[15px] text-bad">O servidor ainda não está pronto para guardar a chave (falta PLUGGY_CREDENTIALS_KEY).</p>}
        <Field label="Client ID"><Input value={clientId} onChange={(e) => setClientId(e.target.value)} autoComplete="off" /></Field>
        <Field label="Client Secret"><Input value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} type="password" autoComplete="new-password" /></Field>
        <div className="grid gap-2.5">
          <Button type="submit" disabled={busy || !clientId.trim() || !clientSecret.trim() || !state.credsKeyConfigured}>{busy ? 'Conferindo…' : 'Guardar chave'}</Button>
          {ready && <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Voltar</Button>}
          {state.myCredentials && (
            <ConfirmDialog title="Remover sua chave da Pluggy?" description="O app deixa de ler os bancos que você conectou até você pôr outra." confirmLabel="Remover"
              onConfirm={async () => { await post({ action: 'deleteCredentials' }, 'Chave removida'); }}
              trigger={<Button type="button" variant="ghost" className="text-bad" disabled={busy}>Remover a chave</Button>} />
          )}
        </div>
      </form>
    );
  }
  return (
    <form className="space-y-5 pt-2" onSubmit={async (e) => { e.preventDefault(); if (itemId.trim() && await post({ action: 'connect', itemId: itemId.trim() }, 'Banco conectado', true)) onDone(); }}>
      <ol className="list-decimal space-y-2 pl-5 text-muted-foreground">
        <li>Em <Out href="https://passport.pluggy.ai/connections">passport.pluggy.ai</Out>, conecte o banco na Carteira.</li>
        <li>Em <Out href="https://passport.pluggy.ai/acesso-api">Acesso via API</Out>, espere aparecer “Disponível na API”.</li>
        <li>Copie o itemId que fica abaixo do banco e cole aqui.</li>
      </ol>
      <Field label="itemId"><Input value={itemId} onChange={(e) => setItemId(e.target.value)} autoComplete="off" /></Field>
      <div className="grid gap-2.5">
        <Button type="submit" disabled={busy || !itemId.trim()}>{busy ? 'Conectando…' : 'Conectar'}</Button>
        <Button type="button" variant="ghost" className="text-muted-foreground" onClick={() => setEditing(true)}>{state.myCredentials ? `Trocar a chave ${state.myCredentials.clientIdHint}` : 'Usar minha própria chave'}</Button>
      </div>
    </form>
  );
}
