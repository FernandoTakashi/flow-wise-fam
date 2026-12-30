import { useEffect, useState, lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/toaster';
import { Toaster as Sonner } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { supabase } from '@/lib/supabase';
import type { Session } from '@supabase/supabase-js';
import { FinanceProvider } from '@/contexts/FinanceContext';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Layout } from '@/components/Layout';
import { PageLoading } from '@/components/PageHeader';
import AuthPage from '@/pages/Auth';
import ResetPassword from '@/pages/ResetPassword';

const SplitApp = lazy(() => import('@/pages/split/SplitApp'));
const Agora = lazy(() => import('@/pages/Agora'));
const Meses = lazy(() => import('@/pages/Meses'));
const Extrato = lazy(() => import('@/pages/Extrato'));
const Recurrences = lazy(() => import('@/pages/Recurrences'));
const Cards = lazy(() => import('@/pages/Cards'));
const Investments = lazy(() => import('@/pages/Investments'));
const Budget = lazy(() => import('@/pages/Budget'));
const Settings = lazy(() => import('@/pages/Settings'));
const NotFound = lazy(() => import('@/pages/NotFound'));

/** Endereços antigos: quem tiver salvo continua chegando no lugar certo. */
const MOVED: Record<string, string> = {
  '/lancamentos': '/extrato', '/saidas': '/extrato', '/receitas': '/extrato?tipo=entrada', '/entradas': '/extrato?tipo=entrada',
  '/projecao': '/meses', '/relatorios': '/meses',
};

const queryClient = new QueryClient();

function FullScreenLoader({ label }: { label: string }) {
  return (
    <div className="flex h-screen w-full flex-col items-center justify-center bg-background">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      <p className="mt-4 text-sm font-medium text-muted-foreground">{label}</p>
    </div>
  );
}

const App = () => {
  const location = useLocation();
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);
  // usuário chegou pelo link de "redefinir senha" — precisa definir a nova
  const [recovery, setRecovery] = useState(
    typeof window !== 'undefined' && window.location.hash.includes('type=recovery'),
  );

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setChecking(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'SIGNED_OUT') setRecovery(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  // Voltou de "Criar conta"/"Entrar" aberto a partir de um convite do
  // Dividir (?invite=<id>, ver SplitInvite.tsx/Auth.tsx) sem sair da
  // página (login direto, sem precisar confirmar e-mail) — a sessão de
  // verdade aparece mas a URL não muda sozinha, então volta pro convite
  // manualmente em vez de cair na tela inicial. Quando o retorno vem de um
  // redirect de verdade (confirmação de e-mail ou Google), o link já
  // aponta direto pra /dividir/convite/<id> e nem passa por aqui.
  useEffect(() => {
    if (!session || session.user.is_anonymous) return;
    const inviteId = new URLSearchParams(window.location.search).get('invite');
    if (inviteId) window.location.href = `/dividir/convite/${inviteId}`;
  }, [session]);

  if (checking) return <FullScreenLoader label="Carregando…" />;

  // Sessão anônima (criada só pra entrar num grupo do Dividir como visitante)
  // NUNCA conta como login de verdade aqui — sem isso, quem chega na
  // carteira normal com essa sessão ainda ativa cai direto no app
  // com uma conta sem nenhuma carteira (handle_new_user pula a criação pra
  // anônimo de propósito), quebrando a tela em vez de pedir login.
  const isRealSession = !!session && !session.user.is_anonymous;

  // "Dividir" é apartado de propósito: fora do Layout/FinanceProvider da
  // carteira, e acessível mesmo sem sessão (o convite cria uma na hora).
  if (location.pathname.startsWith('/dividir')) {
    return (
      <QueryClientProvider client={queryClient}>
        <Toaster />
        <Suspense fallback={<FullScreenLoader label="Carregando…" />}>
          <SplitApp session={session} />
        </Suspense>
      </QueryClientProvider>
    );
  }

  if (recovery) {
    return (
      <QueryClientProvider client={queryClient}>
        <ResetPassword onDone={() => {
          setRecovery(false);
          if (typeof window !== 'undefined') window.history.replaceState(null, '', window.location.pathname);
        }} />
        <Toaster />
      </QueryClientProvider>
    );
  }

  if (!isRealSession) {
    return (
      <QueryClientProvider client={queryClient}>
        <AuthPage />
        <Toaster />
      </QueryClientProvider>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <ErrorBoundary>
          <FinanceProvider>
            <Toaster />
            <Sonner />
            <Layout>
              <Suspense fallback={<PageLoading />}>
                <Routes>
                  <Route path="/" element={<Agora />} />
                  <Route path="/meses" element={<Meses />} />
                  <Route path="/extrato" element={<Extrato />} />
                  <Route path="/fixos" element={<Recurrences />} />
                  <Route path="/cartoes" element={<Cards />} />
                  <Route path="/investimentos" element={<Investments />} />
                  <Route path="/orcamento" element={<Budget />} />
                  <Route path="/ajustes/:assunto?" element={<Settings />} />
                  {Object.entries(MOVED).map(([from, to]) => <Route key={from} path={from} element={<Navigate to={to} replace />} />)}
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
            </Layout>
          </FinanceProvider>
        </ErrorBoundary>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;
