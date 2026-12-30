// Webhook do bot do Telegram: recebe mensagens e cliques de botão.
// Sempre responde 200 rápido (o Telegram re-tenta em não-200).
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { env } from '../_lib/env.js';
import {
  escapeHtml, sendMessage, answerCallback, clearButtons, editMessageText, downloadPhoto,
  type TgUpdate, type TgMessage, type TgCallbackQuery, type TgChatMemberUpdate, type InlineButton,
} from '../_lib/telegram.js';
import { findLink, redeemToken, setPending, takePending, type ChatLink } from '../_lib/chat.js';
import {
  categorizeEntries, loadWalletBundle, markOccurrence, occurrenceTx, createRecurrence,
} from '../_lib/finance.js';
import type { BotFixo } from '../_lib/ask.js';
import { interpret, interpretSplit, interpretSplitImage, type BotSplitAction, type Turn } from '../_lib/brain.js';
import { categoryByShortId, classifyMessage, loadFinance, looseOf, MES, planMessage } from '../_lib/plan.js';
import { spDateISO, formatBRL, toCents, isoParts, dayOfMonthISO } from '../_lib/shared.js';
import { buildSplitGroupContext, type SplitGroupContext } from '../_lib/splitContext.js';
import {
  findSplitGroupIdByTelegramChat, createSplitGroupFromTelegram, connectTelegramChat,
  findOrCreateTelegramMember, createSplitExpense, createSplitPayment, getSplitInvitePreview,
  resolveUserIdForTelegram, resolveSplitTelegramInvite, linkTelegramToUser,
} from '../_lib/splitFinance.js';
import { setSplitPending, peekSplitPending, updateSplitPendingPayload, deleteSplitPending } from '../_lib/splitChat.js';
import { rateLimited, clientIp } from '../_lib/rateLimit.js';

const HELP =
  'Oi, eu sou a <b>Carolina</b>, a assistente da <b>CaRe Wallet</b>.\n\n' +
  'Os lançamentos chegam sozinhos do banco, então aqui é só perguntar:\n' +
  '• <i>quanto ainda posso gastar?</i>\n' +
  '• <i>quanto foi de Uber desde novembro?</i>\n' +
  '• <i>onde gastei mais em dezembro?</i>\n' +
  '• <i>quando foi a última vez que paguei a luz?</i>\n' +
  '• <i>como fica fevereiro?</i>\n\n' +
  '/resumo mostra como está o mês e o que dá para economizar.\n' +
  '/categorizar pergunta o que foram os gastos que eu não reconheci.\n\n' +
  'Também entendo:\n' +
  '• <i>paguei o aluguel</i>, para marcar uma conta fixa\n' +
  '• <i>cadastra academia 89,90 todo dia 10</i>, para criar uma conta fixa\n\n' +
  'Por aqui chegam os lembretes de conta, um resumo toda segunda e um aviso quando o dinheiro está acabando ou quando um banco para de mandar os lançamentos.';

/** quantas perguntas e respostas ficam na memória da conversa */
const TURNS = 3;
const FROM_BANK = 'Os lançamentos agora chegam sozinhos do banco, uma vez por dia. Não precisa me mandar.';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') { res.status(405).send('Method Not Allowed'); return; }

  const secret = env.telegramWebhookSecret();
  if (secret && req.headers['x-telegram-bot-api-secret-token'] !== secret) {
    res.status(401).send('bad secret'); return;
  }

  // já protegido pelo secret acima — isso aqui é defesa extra (secret
  // vazado, ou o próprio Telegram reagindo mal) pra nunca esgotar
  // Anthropic/DB por causa de um único cliente. Responde 200 mesmo
  // quando limita: 429 faria o Telegram insistir em re-tentar.
  if (rateLimited(`tgwebhook:${clientIp(req)}`, 120, 60_000)) {
    res.status(200).json({ ok: true }); return;
  }

  try {
    const update = req.body as TgUpdate;
    // Roteamento por tipo de chat ACONTECE PRIMEIRO, antes de tocar em
    // qualquer tabela — chat privado nunca entra no caminho de código do
    // grupo, e vice-versa. Ver docs/QA_CHECKLIST.md e o dossiê do Dividir.
    if (update?.message?.text) {
      if (update.message.chat.type === 'private') await onMessage(update.message);
      else await onGroupMessage(update.message);
    } else if (update?.message?.photo?.length) {
      if (update.message.chat.type === 'private') await sendMessage(update.message.chat.id, FROM_BANK);
      else await onGroupPhoto(update.message);
    } else if (update?.callback_query) {
      const chatType = update.callback_query.message?.chat.type;
      if (!chatType || chatType === 'private') await onCallback(update.callback_query);
      else await onGroupCallback(update.callback_query);
    } else if (update?.chat_member) {
      await onChatMember(update.chat_member);
    }
  } catch (e) {
    console.error('[tg webhook]', e);
  }
  res.status(200).json({ ok: true });
}

/** O Telegram recusa HTML torto e mais de 4.096 letras; o negrito que o modelo escapa em markdown vira negrito. */
const replyHtml = (text: string): string => escapeHtml(text.slice(0, 3500)).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/\*\*/g, '');

// ---------------------------------------------------------------------------
async function onMessage(msg: TgMessage) {
  const chatId = msg.chat.id;
  const text = (msg.text ?? '').trim();

  if (text.startsWith('/start')) {
    const token = text.slice('/start'.length).trim();
    if (!token) {
      await sendMessage(chatId,
        'Oi! Para conectar, abra o app → <b>Ajustes → Integrações → Conectar Telegram</b> ' +
        'e toque no link gerado lá.');
      return;
    }
    const r = await redeemToken('telegram', String(chatId), token);
    await sendMessage(chatId, r.ok
      ? `✅ Conectado à carteira <b>${r.walletName}</b>${r.userName ? `, ${r.userName}` : ''}!\n\n${HELP}`
      : `❌ ${r.reason}`);
    return;
  }
  if (text === '/help' || text === '/ajuda') { await sendMessage(chatId, HELP); return; }
  if (text === '/id') { await sendMessage(chatId, `chat id: <code>${chatId}</code>`); return; }

  const link = await findLink('telegram', String(chatId));
  if (!link) {
    await sendMessage(chatId, 'Este chat não está conectado. Abra o app → Ajustes → Integrações → Conectar Telegram.');
    return;
  }

  if (text === '/resumo') { await sendPlan(link, chatId); return; }
  if (text === '/categorizar') { await startClassify(link, chatId); return; }

  const pending = await takePending(link.id);
  if (pending?.kind === 'adjust_recurrence') {
    const bare = parseBareAmount(text);
    if (bare) {
      await adjustRecurrence(link, pending.payload as { recId: string; m: number; y: number }, bare, chatId);
      return;
    }
    // não é só um número: a pessoa mudou de assunto, segue como pergunta
  }

  const todayISO = spDateISO(new Date());
  const turns = pending?.kind === 'conversa' ? (pending.payload as { turns: Turn[] }).turns : [];
  const action = await interpret(text, await loadFinance(link.wallet_id, todayISO), turns);

  if (action.intent === 'falhou') {
    await sendMessage(chatId, 'Não consegui responder agora. Enquanto isso, o resumo do mês:');
    await sendPlan(link, chatId);
    return;
  }

  if (action.intent === 'reply') {
    await sendMessage(chatId, replyHtml(action.text));
    await setPending(link.id, 'conversa', { turns: [...turns, { q: text, a: action.text }].slice(-TURNS) });
    return;
  }

  if (action.intent === 'pagar_fixo') {
    const bundle = await loadWalletBundle(link.wallet_id);
    const rec = bundle.recurrences.find((r) => r.id === action.recurrenceId);
    if (!rec) { await sendMessage(chatId, 'Não achei essa conta fixa.'); return; }
    const { m, y } = isoParts(todayISO);
    const occ = await occurrenceTx(rec.id, m, y);
    const amount = action.amountCents ?? occ?.amount_cents ?? rec.amount_cents;
    try {
      await markOccurrence(bundle, link.wallet_id, rec, m, y, amount, link.user_id, link.user_id, 'telegram', action.paidOnISO ?? todayISO);
    } catch (e) {
      // o mais comum: o Pix ainda não chegou do banco
      await sendMessage(chatId, `❌ ${escapeHtml((e as Error).message)}`);
      return;
    }
    await setPending(link.id, 'adjust_recurrence', { recId: rec.id, m: m + 1, y });
    await sendMessage(chatId,
      `✅ <b>${escapeHtml(rec.description)}</b> ${rec.kind === 'income' ? 'recebido' : 'pago'} (${formatBRL(amount)}).\n` +
      'Veio outro valor? Toque em <b>Corrigir valor</b> ou responda só com o número.',
      [[{ text: '✏️ Corrigir valor', callback_data: `adj:${rec.id}:${m + 1}:${y}` }]]);
    return;
  }

  if (action.intent === 'criar_fixo') {
    const f = action.fixo;
    const pendingId = await setPending(link.id, 'criar_fixo', { fixo: f });
    const diaLabel = f.day <= 0 ? 'último dia do mês' : `dia ${f.day}`;
    await sendMessage(chatId,
      `🔁 Novo fixo (${f.kind === 'income' ? 'entrada' : 'saída'}): <b>${escapeHtml(f.description)}</b> — ` +
      `<b>${formatBRL(f.amountCents)}</b>, todo ${diaLabel}. Confirma?`,
      [[
        { text: '✅ Confirmar', callback_data: `ok:${pendingId}` },
        { text: '✖️ Cancelar', callback_data: `no:${pendingId}` },
      ]]);
    return;
  }
}

// ---------------------------------------------------------------------------
// "Dividir" — grupo do Telegram. Isolado de propósito: nunca chama findLink,
// buildWalletContext, interpret() ou qualquer função de finance.ts. Se o
// grupo não está conectado a nenhum split_group, a Carolina fica quieta —
// não fica repetindo "não estou conectado" a cada mensagem de um grupo
// qualquer em que ela foi adicionada por engano.
// ---------------------------------------------------------------------------
interface DespesaPendingPayload {
  description: string; amountCents: number; dateISO: string; paidBy: string; participantIds: string[];
}

/** Card de confirmação de despesa — reaproveitado por texto, foto e pelo "voltar" do editor de participantes. */
function renderDespesaCard(ctx: SplitGroupContext, p: DespesaPendingPayload, pendingId: string): { text: string; buttons: InlineButton[][] } {
  const payerName = ctx.membros.find((m) => m.id === p.paidBy)?.nome ?? '—';
  const names = p.participantIds.map((id) => ctx.membros.find((m) => m.id === id)?.nome).filter(Boolean).join(', ') || '—';
  return {
    text: `💸 <b>${escapeHtml(p.description)}</b> — <b>${formatBRL(p.amountCents)}</b>\n` +
      `Pago por <b>${escapeHtml(payerName)}</b>, dividido entre: ${escapeHtml(names)}.`,
    buttons: [
      [{ text: '✅ Confirmar', callback_data: `oksplit:${pendingId}` }, { text: '✖️ Cancelar', callback_data: `nosplit:${pendingId}` }],
      [{ text: '✏️ Editar participantes', callback_data: `editsplit:${pendingId}` }],
    ],
  };
}

// callback_data do Telegram tem limite de 64 bytes — dois uuid (pendingId +
// memberId) juntos passam disso. Em vez do id, usa a POSIÇÃO do membro numa
// ordem determinística (por id, não a ordem "natural" da query, que não tem
// garantia de ser estável) — recalculada igual dos dois lados.
function sortedMembros(ctx: SplitGroupContext): SplitGroupContext['membros'] {
  return [...ctx.membros].sort((a, b) => a.id.localeCompare(b.id));
}

/** Um botão por membro (✅/⬜) — tocar alterna, "Pronto" volta pro card de confirmação. */
function renderParticipantEditor(ctx: SplitGroupContext, p: DespesaPendingPayload, pendingId: string): { text: string; buttons: InlineButton[][] } {
  const buttons: InlineButton[][] = sortedMembros(ctx).map((m, i) => [{
    text: `${p.participantIds.includes(m.id) ? '✅' : '⬜'} ${m.nome}`,
    callback_data: `togglep:${pendingId}:${i}`,
  }]);
  buttons.push([{ text: 'Pronto', callback_data: `doneeditsplit:${pendingId}` }]);
  return { text: `Quem participa de <b>${escapeHtml(p.description)}</b> — ${formatBRL(p.amountCents)}?`, buttons };
}

async function sendDespesaConfirm(
  chatId: number, groupId: string, fromId: number, ctx: SplitGroupContext, payerMemberId: string, action: Extract<BotSplitAction, { intent: 'despesa' }>,
): Promise<void> {
  const participantIds = action.participantIds ?? ctx.membros.map((m) => m.id);
  const payload: DespesaPendingPayload = {
    description: action.description, amountCents: action.amountCents, dateISO: action.dateISO,
    paidBy: payerMemberId, participantIds,
  };
  const pendingId = await setSplitPending(groupId, fromId, 'despesa', payload as unknown as Record<string, unknown>);
  const { text, buttons } = renderDespesaCard(ctx, payload, pendingId);
  await sendMessage(chatId, text, buttons);
}

async function onGroupMessage(msg: TgMessage): Promise<void> {
  const chatId = msg.chat.id;
  const fromId = msg.from?.id;
  const text = (msg.text ?? '').trim();
  if (!fromId || !text) return;

  if (text.startsWith('/iniciar')) { await handleIniciar(msg); return; }
  if (text.startsWith('/conectar')) { await handleConectar(msg); return; }
  if (text.startsWith('/')) return; // outros comandos não existem no modo grupo — ignora

  const groupId = await findSplitGroupIdByTelegramChat(String(chatId));
  if (!groupId) return;

  const senderName = msg.from?.first_name?.trim() || msg.from?.username || 'Alguém';
  const member = await findOrCreateTelegramMember(groupId, fromId, senderName);
  const { ctx } = await buildSplitGroupContext(groupId);
  const action = await interpretSplit(text, ctx, member.display_name);

  if (action.intent === 'ignorar') return;
  if (action.intent === 'reply') { await sendMessage(chatId, escapeHtml(action.text)); return; }

  if (action.intent === 'despesa') { await sendDespesaConfirm(chatId, groupId, fromId, ctx, member.id, action); return; }

  if (action.intent === 'acerto') {
    const toMember = ctx.membros.find((m) => m.id === action.toMemberId);
    const pendingId = await setSplitPending(groupId, fromId, 'acerto', {
      fromMember: member.id, toMember: action.toMemberId, amountCents: action.amountCents, dateISO: action.dateISO,
    });
    await sendMessage(chatId,
      `🤝 <b>${escapeHtml(member.display_name)}</b> pagou <b>${formatBRL(action.amountCents)}</b> pra <b>${escapeHtml(toMember?.nome ?? '—')}</b>. Confirma?`,
      [[
        { text: '✅ Confirmar', callback_data: `oksplit:${pendingId}` },
        { text: '✖️ Cancelar', callback_data: `nosplit:${pendingId}` },
      ]]);
    return;
  }
}

/** Foto de nota fiscal/comprovante mandada num grupo já conectado ao Dividir. */
async function onGroupPhoto(msg: TgMessage): Promise<void> {
  const chatId = msg.chat.id;
  const fromId = msg.from?.id;
  if (!fromId) return;
  const groupId = await findSplitGroupIdByTelegramChat(String(chatId));
  if (!groupId) return; // grupo não conectado — foto solta não vira nada, sem spam de aviso

  const photo = msg.photo?.at(-1);
  if (!photo) return;

  try {
    const senderName = msg.from?.first_name?.trim() || msg.from?.username || 'Alguém';
    const member = await findOrCreateTelegramMember(groupId, fromId, senderName);
    const { ctx } = await buildSplitGroupContext(groupId);
    const { base64, mediaType } = await downloadPhoto(photo.file_id);
    const action = await interpretSplitImage(base64, mediaType, ctx, member.display_name, msg.caption);

    if (action.intent === 'reply') { await sendMessage(chatId, escapeHtml(action.text)); return; }
    if (action.intent === 'despesa') { await sendDespesaConfirm(chatId, groupId, fromId, ctx, member.id, action); return; }
  } catch (e) {
    console.error('[tg webhook] onGroupPhoto', e);
    await sendMessage(chatId, '❌ Não consegui processar essa foto. Tenta de novo ou manda o valor em texto.');
  }
}

/** /iniciar — cria um split_group novo direto do grupo do Telegram, sem passar pelo app. */
async function handleIniciar(msg: TgMessage): Promise<void> {
  const chatId = msg.chat.id;
  const fromId = msg.from?.id;
  if (!fromId) return;
  const already = await findSplitGroupIdByTelegramChat(String(chatId));
  if (already) { await sendMessage(chatId, 'Esse grupo já está conectado ao Dividir — pode mandar os gastos direto.'); return; }

  try {
    const senderName = msg.from?.first_name?.trim() || msg.from?.username || 'Alguém';
    const { member } = await createSplitGroupFromTelegram(
      String(chatId), msg.chat.title ?? 'Grupo do Telegram', fromId, senderName,
    );
    await sendMessage(chatId,
      `🤝 Grupo <b>${escapeHtml(msg.chat.title ?? 'sem nome')}</b> conectado ao Dividir!\n\n` +
      `A partir de agora, é só mandar o que cada um gastou — ex.: <i>"paguei o jantar, 180"</i> — que eu divido igual entre quem já apareceu aqui.\n` +
      `${escapeHtml(member.display_name)} já é o primeiro membro.`);
  } catch (e) {
    await sendMessage(chatId, `❌ Não consegui criar o grupo: ${escapeHtml((e as Error).message)}`);
  }
}

/** /conectar <token> — liga este grupo do Telegram a um split_group já criado no app. */
async function handleConectar(msg: TgMessage): Promise<void> {
  const chatId = msg.chat.id;
  const token = msg.text?.slice('/conectar'.length).trim();
  if (!token) { await sendMessage(chatId, 'Usa assim: <code>/conectar &lt;token do convite&gt;</code> (gerado no app, botão Convidar).'); return; }

  try {
    const preview = await getSplitInvitePreview(token);
    if (!preview) { await sendMessage(chatId, '❌ Esse convite não é válido ou já foi desativado.'); return; }
    await connectTelegramChat(token, String(chatId));
    await sendMessage(chatId,
      `🤝 Este grupo agora está conectado ao Dividir → <b>${escapeHtml(preview.groupName)}</b>.\n` +
      'É só mandar o que cada um gastou que eu divido igual entre quem aparecer aqui.');
  } catch (e) {
    await sendMessage(chatId, `❌ ${escapeHtml((e as Error).message)}`);
  }
}

/**
 * Alguém entrou (ou saiu/mudou de status) num chat onde a Carolina está.
 * Só nos importa quando é uma entrada via link individual gerado pelo app
 * (ver POST /v1/split resource=telegramInvite) — aí já sabemos quem é sem
 * perguntar nada, e só ligamos o Telegram da pessoa na conta dela
 * (chat_links). Não mexe em split_members: esse membro já existe desde que
 * ela entrou no grupo pelo site.
 */
async function onChatMember(update: TgChatMemberUpdate): Promise<void> {
  if (update.chat.type === 'private') return; // convite individual é sempre pra um grupo
  if (update.new_chat_member.status !== 'member') return;
  const inviteLink = update.invite_link?.invite_link;
  if (!inviteLink) return;
  try {
    const resolved = await resolveSplitTelegramInvite(inviteLink);
    if (!resolved) return; // link do Telegram que não veio da gente (convite normal do grupo etc.)
    await linkTelegramToUser(update.new_chat_member.user.id, resolved.userId);
  } catch (e) {
    console.error('[tg webhook] onChatMember', e);
  }
}

/**
 * Botões de confirmação do modo grupo. NUNCA chama findLink/chat_pending —
 * completamente separado do fluxo de callback da carteira (onCallback).
 * Só quem gerou a pendência pode confirmar o próprio botão.
 */
const EDIT_ACTIONS = ['editsplit', 'togglep', 'doneeditsplit'] as const;

async function onGroupCallback(cq: TgCallbackQuery): Promise<void> {
  const chatId = cq.message?.chat.id;
  const msgId = cq.message?.message_id;
  const data = cq.data ?? '';
  if (!chatId) { await answerCallback(cq.id); return; }
  const [action, pendingId, extra] = data.split(':');
  const isEditAction = (EDIT_ACTIONS as readonly string[]).includes(action);
  if (!pendingId || (!isEditAction && action !== 'oksplit' && action !== 'nosplit')) { await answerCallback(cq.id); return; }

  // SEMPRE espia primeiro (nunca consome antes de saber quem está clicando)
  // — antes disso, qualquer pessoa clicando errado apagava a pendência de
  // verdade (takeSplitPending já deletava antes do "isso não é seu"), e
  // quem lançou não conseguia mais confirmar depois.
  const pending = await peekSplitPending(pendingId);
  if (!pending) { await answerCallback(cq.id, 'Esse pedido expirou.'); return; }
  if (pending.telegramUserId !== cq.from.id) {
    await answerCallback(cq.id, 'Isso não é seu — só quem lançou pode confirmar.');
    return;
  }

  // Editar participantes só atualiza o payload — não apaga a pendência,
  // porque os botões da mensagem continuam usando o MESMO pendingId.
  if (isEditAction) {
    if (pending.kind !== 'despesa') { await answerCallback(cq.id); return; }

    const p = pending.payload as unknown as DespesaPendingPayload;
    const { ctx } = await buildSplitGroupContext(pending.groupId);

    if (action === 'togglep' && extra) {
      const idx = Number(extra);
      const member = sortedMembros(ctx)[idx];
      if (member) {
        const set = new Set(p.participantIds);
        if (set.has(member.id)) { if (set.size > 1) set.delete(member.id); } else { set.add(member.id); }
        p.participantIds = [...set];
        await updateSplitPendingPayload(pendingId, p as unknown as Record<string, unknown>);
      }
    }

    const view = action === 'doneeditsplit'
      ? renderDespesaCard(ctx, p, pendingId)
      : renderParticipantEditor(ctx, p, pendingId);
    if (msgId) await editMessageText(chatId, msgId, view.text, view.buttons).catch((e) => console.error('[tg webhook] editMessageText', e));
    await answerCallback(cq.id);
    return;
  }

  if (action === 'nosplit') {
    await deleteSplitPending(pendingId);
    if (msgId) await clearButtons(chatId, msgId).catch(() => undefined);
    await answerCallback(cq.id, 'Cancelado');
    return;
  }

  try {
    await deleteSplitPending(pendingId);
    // "quem criou" pro app é sempre uma conta de verdade (profiles.id), nunca
    // um split_members.id — resolve pelo Telegram, null se a pessoa nunca
    // conectou o Telegram pessoal dela a nenhuma carteira.
    const createdBy = await resolveUserIdForTelegram(cq.from.id);

    if (pending.kind === 'despesa') {
      const p = pending.payload as {
        description: string; amountCents: number; dateISO: string; paidBy: string; participantIds: string[];
      };
      await createSplitExpense(pending.groupId, {
        description: p.description, amountCents: p.amountCents, paidBy: p.paidBy,
        dateISO: p.dateISO, participantIds: p.participantIds,
      }, createdBy);
      if (msgId) await clearButtons(chatId, msgId).catch(() => undefined);
      await answerCallback(cq.id, 'Lançado ✅');
      await sendMessage(chatId, `✅ Despesa registrada: <b>${escapeHtml(p.description)}</b> — ${formatBRL(p.amountCents)}.`);
      return;
    }

    if (pending.kind === 'acerto') {
      const p = pending.payload as { fromMember: string; toMember: string; amountCents: number; dateISO: string };
      await createSplitPayment(pending.groupId, p.fromMember, p.toMember, p.amountCents, p.dateISO, null, createdBy);
      if (msgId) await clearButtons(chatId, msgId).catch(() => undefined);
      await answerCallback(cq.id, 'Registrado ✅');
      await sendMessage(chatId, `✅ Acerto registrado — ${formatBRL(p.amountCents)}.`);
      return;
    }

    await answerCallback(cq.id);
  } catch (e) {
    await answerCallback(cq.id, 'Erro');
    await sendMessage(chatId, `❌ ${escapeHtml((e as Error).message)}`);
  }
}

// ---------------------------------------------------------------------------
async function onCallback(cq: TgCallbackQuery) {
  const chatId = cq.message?.chat.id;
  const msgId = cq.message?.message_id;
  const data = cq.data ?? '';
  if (!chatId) { await answerCallback(cq.id); return; }

  const link = await findLink('telegram', String(chatId));
  if (!link) { await answerCallback(cq.id, 'Chat não conectado.'); return; }

  const [action, a1, a2, a3] = data.split(':');

  if (action === 'no') {
    await takePending(link.id, a1);
    if (msgId) await clearButtons(chatId, msgId).catch(() => undefined);
    await answerCallback(cq.id, 'Cancelado');
    return;
  }

  if (action === 'ok') {
    const p = await takePending(link.id, a1);
    if (!p) { await answerCallback(cq.id, 'Esse pedido expirou.'); return; }

    try {
      if (p.kind === 'criar_fixo') {
        const f = (p.payload as { fixo: BotFixo }).fixo;
        const { y, m } = isoParts(spDateISO(new Date()));
        await createRecurrence(link.wallet_id, {
          description: f.description, kind: f.kind, amountCents: f.amountCents, day: f.day,
          accountId: f.accountId, categoryId: f.categoryId, startDate: dayOfMonthISO(y, m, 1),
        });
        if (msgId) await clearButtons(chatId, msgId).catch(() => undefined);
        await answerCallback(cq.id, 'Fixo criado ✅');
        await sendMessage(chatId, `✅ Fixo <b>${escapeHtml(f.description)}</b> criado — ${formatBRL(f.amountCents)}.`);
        return;
      }

      await answerCallback(cq.id, 'Esse pedido expirou.');
    } catch (e) {
      await answerCallback(cq.id, 'Erro');
      await sendMessage(chatId, `❌ ${escapeHtml((e as Error).message)}`);
    }
    return;
  }

  if (action === 'catgo') {
    await answerCallback(cq.id);
    await startClassify(link, chatId);
    return;
  }

  if ((action === 'cat' && a1 && a2) || (action === 'catskip' && a1)) {
    await answerClassify(link, cq, chatId, a1, action === 'cat' ? a2 : null);
    return;
  }

  if (action === 'pay' && a1 && a2 && a3) {
    const month0 = Number(a2) - 1;
    const year = Number(a3);
    try {
      const bundle = await loadWalletBundle(link.wallet_id);
      const rec = bundle.recurrences.find((r) => r.id === a1);
      if (!rec) { await answerCallback(cq.id, 'Recorrência não encontrada'); return; }
      const occ = await occurrenceTx(rec.id, month0, year);
      const amount = occ?.amount_cents ?? rec.amount_cents;
      await markOccurrence(bundle, link.wallet_id, rec, month0, year, amount, link.user_id, link.user_id, 'telegram', spDateISO(new Date()));
      if (msgId) await clearButtons(chatId, msgId).catch(() => undefined);
      await answerCallback(cq.id, 'Pago ✅');
      await setPending(link.id, 'adjust_recurrence', { recId: rec.id, m: Number(a2), y: year });
      await sendMessage(chatId,
        `✅ <b>${escapeHtml(rec.description)}</b> marcado como pago (${formatBRL(amount)}).\n` +
        'Veio outro valor? Toque em <b>Corrigir valor</b> ou responda só com o número certo.',
        [[{ text: '✏️ Corrigir valor', callback_data: `adj:${a1}:${a2}:${a3}` }]]);
    } catch (e) {
      await answerCallback(cq.id, 'Erro');
      await sendMessage(chatId, `❌ ${escapeHtml((e as Error).message)}`);
    }
    return;
  }

  if (action === 'adj' && a1 && a2 && a3) {
    await setPending(link.id, 'adjust_recurrence', { recId: a1, m: Number(a2), y: Number(a3) });
    await answerCallback(cq.id, 'Manda o valor');
    await sendMessage(chatId, 'Qual o valor real? Responda só com o número (ex.: <code>243,10</code>).');
    return;
  }

  await answerCallback(cq.id);
}

// ---------------------------------------------------------------------------
async function adjustRecurrence(
  link: ChatLink, payload: { recId: string; m: number; y: number }, cents: number, chatId: number,
) {
  const bundle = await loadWalletBundle(link.wallet_id);
  const rec = bundle.recurrences.find((r) => r.id === payload.recId);
  if (!rec) { await sendMessage(chatId, 'Recorrência não encontrada.'); return; }
  await markOccurrence(bundle, link.wallet_id, rec, payload.m - 1, payload.y, cents, link.user_id, link.user_id, 'telegram');
  await sendMessage(chatId, `✅ Valor de <b>${escapeHtml(rec.description)}</b> ajustado para ${formatBRL(cents)}.`);
}

/** /resumo: quanto ainda dá para gastar, os tetos e as dicas. */
async function sendPlan(link: ChatLink, chatId: number): Promise<void> {
  const message = planMessage(await loadFinance(link.wallet_id, spDateISO(new Date())));
  await sendMessage(chatId, message?.text ?? 'Ainda não há movimento neste mês para resumir.', message?.buttons);
}

/** /categorizar: pergunta um gasto por vez, do maior pro menor. */
async function startClassify(link: ChatLink, chatId: number): Promise<void> {
  const d = await loadFinance(link.wallet_id, spDateISO(new Date()));
  const { m, y } = isoParts(d.today);
  const message = classifyMessage(d, m, y);
  await sendMessage(chatId, message?.text ?? `Nada para dizer: reconheci todos os gastos de ${MES[m]}.`, message?.buttons);
}

/** Resposta (ou "pular", com `shortCategoryId` null) de um gasto; em seguida manda o próximo. */
async function answerClassify(link: ChatLink, cq: TgCallbackQuery, chatId: number, txId: string, shortCategoryId: string | null): Promise<void> {
  const msgId = cq.message?.message_id;
  const replace = (text: string) => (msgId ? editMessageText(chatId, msgId, text).catch(() => undefined) : Promise.resolve(undefined));
  try {
    const d = await loadFinance(link.wallet_id, spDateISO(new Date()));
    const at = looseOf(d, txId);
    if (!at) {
      await answerCallback(cq.id, 'Esse já foi respondido.');
      if (msgId) await clearButtons(chatId, msgId).catch(() => undefined);
      return;
    }
    const what = `${escapeHtml(at.group.name)}, ${formatBRL(at.group.cents)}`;
    if (shortCategoryId) {
      const category = categoryByShortId(d, shortCategoryId);
      if (!category) { await answerCallback(cq.id, 'Essa categoria não existe mais.'); return; }
      await categorizeEntries(link.wallet_id, at.group.ids, category.id);
      await answerCallback(cq.id, 'Anotado ✅');
      await replace(`✅ ${what}: <b>${escapeHtml(category.name)}</b>`);
    } else {
      await answerCallback(cq.id, 'Pulado');
      await replace(`${what}: ficou para depois`);
    }
    const next = classifyMessage(d, at.month, at.year, at.index + 1);
    await sendMessage(chatId, next?.text ?? 'Pronto, eram esses. Quando um desses nomes aparecer de novo, já uso a categoria escolhida.', next?.buttons);
  } catch (e) {
    await answerCallback(cq.id, 'Erro').catch(() => undefined);
    await sendMessage(chatId, `❌ ${escapeHtml((e as Error).message)}`);
  }
}

/**
 * Só aceita a mensagem como "valor de ajuste" se ela for essencialmente um
 * número puro (opcional R$ / "reais"). "15,03 Uber crédito Itaú" NÃO passa —
 * isso é um lançamento novo, não a correção do fixo que acabou de ser pago.
 */
function parseBareAmount(text: string): number | null {
  const cleaned = text.trim()
    .replace(/^(r\$|rs)\s*/i, '')
    .replace(/\s*(reais?|contos?|pilas?|paus?)$/i, '')
    .trim();
  if (!/^\d{1,3}(\.\d{3})+(,\d{1,2})?$|^\d+(?:[.,]\d{1,2})?$/.test(cleaned)) return null;
  const cents = toCents(cleaned);
  return cents > 0 ? cents : null;
}
