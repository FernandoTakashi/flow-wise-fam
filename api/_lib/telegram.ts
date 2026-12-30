// Adaptador fino do canal. Hoje só Telegram; a interface `sendMessage` é o
// ponto de extensão para o WhatsApp Cloud API mais tarde.
import { env } from './env.js';

const API = (method: string) => `https://api.telegram.org/bot${env.telegramToken()}/${method}`;

export interface InlineButton {
  text: string;
  callback_data: string;
}

export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  callback_query?: TgCallbackQuery;
  chat_member?: TgChatMemberUpdate;
}
export interface TgChatMemberUpdate {
  chat: { id: number; type: string; title?: string };
  new_chat_member: { status: string; user: { id: number; first_name?: string; username?: string } };
  invite_link?: { invite_link: string };
}
export interface TgPhotoSize {
  file_id: string;
  file_size?: number;
  width: number;
  height: number;
}
export interface TgMessage {
  message_id: number;
  from?: { id: number; first_name?: string; username?: string };
  chat: { id: number; type: string; title?: string };
  text?: string;
  photo?: TgPhotoSize[];
  caption?: string;
}
export interface TgCallbackQuery {
  id: string;
  from: { id: number; first_name?: string };
  message?: TgMessage;
  data?: string;
}

async function call<T = unknown>(method: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(API(method), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as { ok: boolean; result?: T; description?: string };
  if (!json.ok) throw new Error(`Telegram ${method}: ${json.description ?? res.status}`);
  return json.result as T;
}

export function sendMessage(
  chatId: number | string,
  text: string,
  buttons?: InlineButton[][],
): Promise<TgMessage> {
  return call<TgMessage>('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
  });
}

export function answerCallback(id: string, text?: string): Promise<unknown> {
  return call('answerCallbackQuery', { callback_query_id: id, ...(text ? { text } : {}) });
}

/** Remove os botões de uma mensagem já enviada (após o usuário decidir). */
export function clearButtons(chatId: number | string, messageId: number): Promise<unknown> {
  return call('editMessageReplyMarkup', { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } });
}

/** Troca texto + botões de uma mensagem já enviada (ex.: alternar entre o card de confirmação e o editor de participantes). */
export function editMessageText(
  chatId: number | string, messageId: number, text: string, buttons?: InlineButton[][],
): Promise<unknown> {
  return call('editMessageText', {
    chat_id: chatId, message_id: messageId, text,
    parse_mode: 'HTML', disable_web_page_preview: true,
    ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
  });
}

/** o menu que aparece ao digitar "/" no chat */
const COMMANDS = [
  { command: 'resumo', description: 'Quanto ainda dá para gastar e dicas' },
  { command: 'categorizar', description: 'Dizer o que foram os gastos sem categoria' },
  { command: 'ajuda', description: 'O que eu sei fazer' },
  { command: 'desfazer', description: 'Apagar o último lançamento' },
  { command: 'id', description: 'Ver o id deste chat' },
];

export function setMyCommands(): Promise<unknown> {
  return call('setMyCommands', { commands: COMMANDS });
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function setWebhook(url: string, secret?: string): Promise<unknown> {
  return call('setWebhook', {
    url,
    ...(secret ? { secret_token: secret } : {}),
    allowed_updates: ['message', 'callback_query', 'chat_member'],
  });
}

/**
 * Convite individual (uma pessoa só) pro grupo do Telegram — a Carolina
 * precisa ser admin do grupo com permissão de convidar. Quando alguém entra
 * usando esse link, o Telegram avisa no update `chat_member` qual link foi
 * usado, e isso é o que deixa a gente saber quem é sem precisar perguntar.
 */
export function createChatInviteLink(chatId: number | string, name?: string): Promise<{ invite_link: string }> {
  return call<{ invite_link: string }>('createChatInviteLink', {
    chat_id: chatId,
    member_limit: 1,
    ...(name ? { name: name.slice(0, 32) } : {}),
  });
}

export function getMe(): Promise<{ id: number; username?: string }> {
  return call('getMe', {});
}

export type ImageMediaType = 'image/jpeg' | 'image/png' | 'image/webp';

/** Baixa uma foto enviada pelo usuário (maior resolução) e devolve em base64 + o media type. */
export async function downloadPhoto(fileId: string): Promise<{ base64: string; mediaType: ImageMediaType }> {
  const file = await call<{ file_path?: string }>('getFile', { file_id: fileId });
  if (!file.file_path) throw new Error('Telegram não devolveu o arquivo.');
  const url = `https://api.telegram.org/file/bot${env.telegramToken()}/${file.file_path}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Falha ao baixar a foto (${res.status}).`);
  const buf = Buffer.from(await res.arrayBuffer());
  const ext = file.file_path.split('.').pop()?.toLowerCase();
  const mediaType: ImageMediaType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  return { base64: buf.toString('base64'), mediaType };
}
