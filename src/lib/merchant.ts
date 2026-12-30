// O banco manda a descrição como sai na maquininha: tudo maiúsculo, cidade grudada
// no fim e a parcela no meio. Aqui vira um nome legível; o texto original não muda.
const CITY = /(SAO PAULO|SAO CAETANO( D[OA]?)?|SANTO ANDRE|SAO BERNARDO( D[OA]?)?|SAO JOSE( D[OE]S?)?|OSASCO|GUARULHOS|CAMPINAS|BARUERI|DIADEMA|MAUA|RIO DE JANEIR[O]?|BELO HORIZONT[E]?|CURITIBA|BRASILIA)\s*(BRA?)?$/i;
const SMALL = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'para', 'com']);
const KEEP = /^(sa|s\.a\.?|ltda|me|cdb|rdb|pix|ted|iof|ir|tv|sp|rj|cptm)$/i;

// quem processou o pagamento, não a loja: "MP*LOJA" é Loja, mas "UBER *TRIP" é Uber
const GATEWAY = /^(mercado ?pago|pag ?seguro|paypal|sumup|stone|ton|cielo|getnet|rede|zoop|infinite ?pay|[a-z]{2,3})$/i;
/** O pedaço de "A*B" que diz onde foi. */
function starred(s: string): string {
  const at = s.indexOf('*');
  if (at < 0) return s;
  // "Uber UBER *TRIP" repete o nome
  const before = s.slice(0, at).trim().split(/\s+/).filter((w, i, all) => i === 0 || w.toLowerCase() !== all[i - 1].toLowerCase()).join(' ');
  const after = s.slice(at + 1).trim();
  return before && !(after && GATEWAY.test(before)) ? before : after || s;
}

const title = (s: string): string => s.toLowerCase().split(' ')
  .map((w, i) => (KEEP.test(w) ? w.toUpperCase() : i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
  .join(' ');
const pretty = (s: string): string => {
  const t = s.replace(/\s+/g, ' ').trim();
  // só mexe em caixa quando veio tudo maiúsculo
  return /[a-zà-ú]/.test(t) ? t : title(t);
};

export function merchantName(raw: string): string {
  // a devolução traz o nome da loja depois do aviso: quem mostra diz que foi cancelada
  const text = (raw ?? '').trim().replace(/^(cancelamento|estorno)( parcial)? de compra\s*[-|:]\s*(?=\S)/i, '');
  if (!text) return 'Sem descrição';
  const [head, ...rest] = text.split('|');
  const who = rest.join(' ').trim();
  if (who) {
    if (/pix|transfer/i.test(head)) return `${/receb/i.test(head) ? 'Pix de' : 'Pix para'} ${pretty(who)}`;
    return pretty(who);
  }
  let s = text
    .replace(/\s*-?\s*DOCTO:?\s*\d+\s*$/i, '')
    .replace(/^d[eé]bito autom[aá]tico\s+(d[ao]\s+)?(.+?)(\s+\d{5,})?$/i, '$2')
    .replace(/^(compra (no )?(d[eé]bito|cr[eé]dito))\s+/i, '')
    .replace(/\s*\(?\d{1,2}\/\d{1,2}\)?\s*$/, '');                    // parcela no fim
  const pix = /^pix (recebido|enviado)\s*[-:]?\s*(de[sm]?:?)?\s+(.+)$/i.exec(s);
  if (pix) return `${/receb/i.test(pix[1]) ? 'Pix de' : 'Pix para'} ${pretty(pix[3].replace(/\s+\d{2}\/\d{2}$/, ''))}`;
  s = s.replace(CITY, '').replace(/BRA$/, (m, at: number, all: string) => (all === all.toUpperCase() && at > 8 ? '' : m));
  return pretty(starred(s)) || pretty(text);
}
