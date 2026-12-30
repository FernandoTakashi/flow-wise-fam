# Bot do Telegram + débito automático + lembretes — setup

Implementa:

- **Débito automático** (`recurrences.autopay`): só um marcador visual — o cron NÃO
  lança nada sozinho; o pagamento é sempre marcado à mão. Aparece como tag no lembrete.
- **Lembretes diários** (Vercel Cron, 08:00 BRT): toda conta fixa de saída vencendo/
  atrasada e não paga chega no Telegram com botão **[Paguei]** (um lembrete por conta
  por dia).
- **Aviso do banco** (`api/_lib/bankHealth.ts`): na mesma rotina, avisa quando um banco parou de
  mandar os lançamentos, quando a autorização ou a chave da Pluggy está a 15 dias de vencer, ou
  quando a chave foi recusada. Enquanto não resolver, repete uma vez por semana.
- **Cérebro Haiku** (`api/_lib/brain.ts`): na conversa particular, o Claude Haiku recebe um retrato
  da carteira (`api/_lib/context.ts`) e três ferramentas (`api/_lib/ask.ts`):
  - **buscar lançamentos** por período, nome, categoria, conta ou pessoa ("quanto foi de Uber desde
    novembro?"). Quem soma é o código, com as mesmas regras das telas; o modelo só escolhe a busca;
  - **marcar conta fixa paga** ("paguei o aluguel");
  - **cadastrar uma conta fixa** ("cadastra academia 89,90 todo dia 10") → **[Confirmar]**.
  Ele lembra das 3 últimas perguntas por uma hora. Nada é lançado por aqui: os lançamentos vêm do
  banco. Sem `ANTHROPIC_API_KEY`, ou com o Claude fora do ar, responde com o resumo do mês.

Arquitetura: `api/` (Vercel Functions) + `api/cron/reminders.ts` (Vercel Cron) +
`supabase/migrations/20260908000001_bot_autopay_reminders.sql`. Sem servidor dedicado.

---

## 1. Aplicar a migration

Só adiciona colunas (com default) e tabelas novas — **não** mexe em dados.

**SQL Editor:** cole `supabase/migrations/20260908000001_bot_autopay_reminders.sql` → Run.
Depois versione:

```sh
npx supabase migration repair --status applied 20260908000001
```

Ou via CLI: `npm run db:push`.

Tabelas novas: `chat_links`, `chat_link_tokens`, `chat_pending`, `notification_log`.
Colunas novas: `transactions.source`, `recurrences.autopay`.

## 2. Criar o bot

1. No Telegram, fale com **@BotFather** → `/newbot` → escolha nome e **username**
   (termina em `bot`, ex.: `MinhaGranaBot`).
2. Guarde o **token** (`123456:ABC-...`).
3. `/setprivacy` → **Disable** (deixa o bot ler mensagens normais no chat).

## 3. Variáveis de ambiente

No painel da Vercel → Project → Settings → Environment Variables (todas em Production):

| Nome | Valor |
|---|---|
| `VITE_SUPABASE_URL` | já existe |
| `VITE_SUPABASE_ANON_KEY` | já existe |
| `VITE_TELEGRAM_BOT_USERNAME` | `MinhaGranaBot` (sem @) |
| `SUPABASE_URL` | mesma URL do `VITE_SUPABASE_URL` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Settings → API → `service_role` (secreta!) |
| `ANTHROPIC_API_KEY` | opcional — sem ela o bot responde só com o resumo do mês |
| `TELEGRAM_BOT_TOKEN` | token do BotFather |
| `TELEGRAM_BOT_USERNAME` | `MinhaGranaBot` |
| `TELEGRAM_WEBHOOK_SECRET` | string aleatória longa (ex.: `openssl rand -hex 24`) |
| `CRON_SECRET` | outra string aleatória longa |
| `PUBLIC_APP_URL` | `https://SEU-APP.vercel.app` |

Para rodar local, espelhe em `.env` (veja `.env.example`).

## 4. Deploy

```sh
git add -A && git commit -m "bot telegram + autopay + lembretes"
vercel --prod           # ou push para a branch conectada
```

O `vercel.json` já registra o cron `/api/cron/reminders` às `0 11 * * *` (UTC = 08:00 BRT).

## 5. Registrar o webhook do Telegram

Uma vez, após o deploy:

```
https://SEU-APP.vercel.app/api/tg/set-webhook?key=<CRON_SECRET>
```

Deve responder `{ "ok": true, "webhook": ".../api/tg/webhook", "bot": "MinhaGranaBot" }`.

## 6. Conectar no app

App → **Ajustes → Integrações → Telegram → Gerar link de conexão** → abrir o link no
celular → **Iniciar**. O app detecta a conexão em alguns segundos.

Cada usuário conecta o seu chat; o vínculo aponta para a **carteira atual** no momento
da geração do link.

## 7. Testar

- **Pergunta:** mande `quanto gastei com mercado este mês?` → o valor é o mesmo do app.
- **Lembrete:** cadastre um fixo de saída com vencimento hoje ou no passado e force o cron:
  ```
  https://SEU-APP.vercel.app/api/cron/reminders?key=<CRON_SECRET>
  ```
  (`&date=2026-09-10` simula outro dia). Retorna um resumo JSON; o Telegram recebe a
  lista com botões **[Paguei]**.

## Limitações conhecidas (v1)

- O lembrete olha só a ocorrência do **mês corrente** — uma conta que virou o mês
  sem pagar não é re-cobrada pelo bot (continua visível no Dashboard).
- Vercel Hobby: cron **1×/dia**, com possível atraso de alguns minutos.
- WhatsApp: o código tem um adaptador de canal (`api/_lib/telegram.ts`), mas o WhatsApp
  Cloud API ainda não está plugado (exige conta Meta Business + template aprovado).
