// GERADO por `npm run build:core` a partir de src/core/server.ts. Não edite aqui.

// src/core/banks.ts
var BANK_NAME = {
  itau: "Itaú",
  nubank: "Nubank",
  bradesco: "Bradesco",
  santander: "Santander",
  bb: "Banco do Brasil",
  caixa: "Caixa",
  inter: "Inter",
  c6: "C6 Bank",
  outro: "Conta"
};
var PATTERNS = [
  ["itau", /\bita[uú]\b/i],
  ["nubank", /\bnu\s*(bank|pagamentos|financeira)\b/i],
  ["bradesco", /bradesco/i],
  ["santander", /santander/i],
  ["bb", /banco do brasil/i],
  ["caixa", /caixa econ[oô]mica/i],
  ["inter", /\b(banco )?inter\b/i],
  ["c6", /\bc6\b/i]
];
var bankFromText = (text) => PATTERNS.find(([, re]) => re.test(text))?.[0] ?? "outro";
function attachBanks(accounts, rows) {
  const bankOf = /* @__PURE__ */ new Map();
  for (const id of new Set(rows.map((r) => r.connectionId))) {
    bankOf.set(id, bankFromText(rows.filter((r) => r.connectionId === id).map((r) => r.bankName).join(" | ")));
  }
  return accounts.map((a) => {
    const r = rows.find((x) => x.accountId === a.id);
    if (!r) return a;
    const { connectionId, accountId: _a, bankName, ...link } = r;
    const own = bankFromText(bankName);
    return { ...a, bank: { ...link, bank: own !== "outro" ? own : bankOf.get(connectionId) ?? "outro" } };
  });
}
var LEVEL = {
  BLACK: "Black",
  PLATINUM: "Platinum",
  GOLD: "Gold",
  SIGNATURE: "Signature",
  INFINITE: "Infinite",
  INTERNACIONAL: "Internacional",
  NACIONAL: "Nacional",
  STANDARD: "Standard",
  CLASSIC: "Classic",
  GRAFITE: "Grafite"
};
var bankKey = (a) => a.bank?.bank ?? bankFromText(a.name);
function accountLabel(a) {
  const level = LEVEL[(a.bank?.level ?? "").toUpperCase()];
  if (a.kind !== "card" || !level || bankKey(a) === "outro") return a.name;
  return `${BANK_NAME[bankKey(a)]} ${level}`;
}

// src/core/bankHealth.ts
var DAY_MS = 864e5;
var WARN_DAYS = 30;
var STALE_DAYS = 3;
var EXPIRED = { kind: "expired", text: "A autorização venceu. Renove no Pluggy Passport." };
var BY_STATUS = {
  UPDATING: { kind: "reading", text: "O banco está sendo lido agora." },
  OUTDATED: { kind: "unfinished", text: "A última leitura não terminou. Tente atualizar." },
  WAITING_USER_INPUT: { kind: "waiting", text: "O banco está esperando uma confirmação sua no Pluggy Passport." },
  LOGIN_ERROR: EXPIRED
};
function bankProblem(c, nowMs) {
  const consentDays = c.consentExpiresAt ? Math.floor((Date.parse(c.consentExpiresAt) - nowMs) / DAY_MS) : null;
  if (c.status && c.status !== "UPDATED") return BY_STATUS[c.status] ?? { kind: "unknown", text: "O banco não respondeu direito. Tente atualizar." };
  if (consentDays != null && consentDays <= 0) return EXPIRED;
  const quiet = c.lastSyncedAt ? Math.floor((nowMs - Date.parse(c.lastSyncedAt)) / DAY_MS) : 0;
  if (quiet >= STALE_DAYS) return { kind: "stale", text: `Não chega nada novo há ${quiet} dias. Confira a conexão no Pluggy Passport.` };
  if (consentDays != null && consentDays <= WARN_DAYS) {
    return { kind: "expiring", text: `A autorização vence em ${consentDays} ${consentDays === 1 ? "dia" : "dias"}. Renove no Pluggy Passport.` };
  }
  return null;
}

// src/lib/dates.ts
var MONTHS_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro"
];
var toISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
var isoParts = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m: (m || 1) - 1, d: d || 1 };
};
var parseISO = (iso) => {
  const { y, m, d } = isoParts(iso);
  return new Date(y, m, d);
};
var MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
var formatDayMonthShort = (iso) => {
  const { m, d } = isoParts(iso);
  return `${d} ${MONTHS_SHORT[m]}`;
};
var addDaysISO = (iso, days) => {
  const { y, m, d } = isoParts(iso);
  return toISO(new Date(y, m, d + days));
};
var daysBetween = (from, to) => Math.round((parseISO(to).getTime() - parseISO(from).getTime()) / 864e5);
var dayOfMonthISO = (year, month, day) => {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return toISO(new Date(year, month, Math.min(day, lastDay)));
};
var recurrenceDueISO = (year, month, day) => day <= 0 ? toISO(new Date(year, month + 1, 0)) : dayOfMonthISO(year, month, day);
var EARLY_DUE_DAY = 14;
var invoiceOffsets = (closingDay, dueDay) => {
  const due = dueDay <= EARLY_DUE_DAY ? 1 : 0;
  return { closing: dueDay > closingDay ? due : due - 1, due };
};
var resolveInvoiceRef = (dateISO, closingDay, dueDay) => {
  const { y, m, d } = isoParts(dateISO);
  const ref = new Date(y, m + (d > closingDay ? 1 : 0) - invoiceOffsets(closingDay, dueDay).closing, 1);
  return { refMonth: ref.getMonth() + 1, refYear: ref.getFullYear() };
};
var invoiceDates = (refMonth, refYear, closingDay, dueDay) => {
  const offsets = invoiceOffsets(closingDay, dueDay);
  return {
    closingDate: dayOfMonthISO(refYear, refMonth - 1 + offsets.closing, closingDay),
    dueDate: dayOfMonthISO(refYear, refMonth - 1 + offsets.due, dueDay)
  };
};

// src/lib/merchant.ts
var CITY = /(SAO PAULO|SAO CAETANO( D[OA]?)?|SANTO ANDRE|SAO BERNARDO( D[OA]?)?|SAO JOSE( D[OE]S?)?|OSASCO|GUARULHOS|CAMPINAS|BARUERI|DIADEMA|MAUA|RIO DE JANEIR[O]?|BELO HORIZONT[E]?|CURITIBA|BRASILIA)\s*(BRA?)?$/i;
var SMALL = /* @__PURE__ */ new Set(["de", "da", "do", "das", "dos", "e", "em", "para", "com"]);
var KEEP = /^(sa|s\.a\.?|ltda|me|cdb|rdb|pix|ted|iof|ir|tv|sp|rj|cptm)$/i;
var GATEWAY = /^(mercado ?pago|pag ?seguro|paypal|sumup|stone|ton|cielo|getnet|rede|zoop|infinite ?pay|[a-z]{2,3})$/i;
function starred(s) {
  const at = s.indexOf("*");
  if (at < 0) return s;
  const before = s.slice(0, at).trim().split(/\s+/).filter((w, i, all) => i === 0 || w.toLowerCase() !== all[i - 1].toLowerCase()).join(" ");
  const after = s.slice(at + 1).trim();
  return before && !(after && GATEWAY.test(before)) ? before : after || s;
}
var title = (s) => s.toLowerCase().split(" ").map((w, i) => KEEP.test(w) ? w.toUpperCase() : i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
var pretty = (s) => {
  const t = s.replace(/\s+/g, " ").trim();
  return /[a-zà-ú]/.test(t) ? t : title(t);
};
function merchantName(raw) {
  const text = (raw ?? "").trim().replace(/^(cancelamento|estorno)( parcial)? de compra\s*[-|:]\s*(?=\S)/i, "");
  if (!text) return "Sem descrição";
  const [head, ...rest] = text.split("|");
  const who = rest.join(" ").trim();
  if (who) {
    if (/pix|transfer/i.test(head)) return `${/receb/i.test(head) ? "Pix de" : "Pix para"} ${pretty(who)}`;
    return pretty(who);
  }
  let s = text.replace(/\s*-?\s*DOCTO:?\s*\d+\s*$/i, "").replace(/^d[eé]bito autom[aá]tico\s+(d[ao]\s+)?(.+?)(\s+\d{5,})?$/i, "$2").replace(/^(compra (no )?(d[eé]bito|cr[eé]dito))\s+/i, "").replace(/\s*\(?\d{1,2}\/\d{1,2}\)?\s*$/, "");
  const pix = /^pix (recebido|enviado)\s*[-:]?\s*(de[sm]?:?)?\s+(.+)$/i.exec(s);
  if (pix) return `${/receb/i.test(pix[1]) ? "Pix de" : "Pix para"} ${pretty(pix[3].replace(/\s+\d{2}\/\d{2}$/, ""))}`;
  s = s.replace(CITY, "").replace(/BRA$/, (m, at, all) => all === all.toUpperCase() && at > 8 ? "" : m);
  return pretty(starred(s)) || pretty(text);
}

// src/core/names.ts
var givenName = (t) => t.source === "import" && t.note?.trim() || null;
var txName = (t) => givenName(t) ?? merchantName(t.description);

// src/core/others.ts
var PREFIX = "other:";
var otherWho = (personId) => `${PREFIX}${personId}`;
function theirPart(accounts) {
  const userOf = new Map(accounts.flatMap((a) => a.otherPersonId ? [[a.id, a.otherPersonId]] : []));
  return (t) => {
    if (t.kind === "transfer" || t.otherCents === 0) return null;
    if (t.otherPersonId) return { personId: t.otherPersonId, cents: Math.min(t.otherCents ?? t.amountCents, t.amountCents) };
    const user = userOf.get(t.accountId);
    return user ? { personId: user, cents: t.amountCents } : null;
  };
}
var allTheirs = (accounts) => {
  const part = theirPart(accounts);
  return (t) => {
    const theirs = part(t);
    return !!theirs && theirs.cents > 0 && theirs.cents === t.amountCents;
  };
};
function ownShare(transactions, accounts) {
  const part = theirPart(accounts);
  return transactions.flatMap((t) => {
    const theirs = part(t);
    if (!theirs || theirs.cents === 0) return [t];
    const amountCents = t.amountCents - theirs.cents;
    return amountCents > 0 ? [{ ...t, amountCents, otherPersonId: null, otherCents: 0 }] : [];
  });
}
var ownOfEntry = (t) => t.amountCents - (theirPart([])(t)?.cents ?? 0);
var installmentBase = (description) => description.replace(/\s*\d{1,2}\/\d{1,2}\s*$/, "").trim().toUpperCase();
var purchaseKey = (t) => t.installmentNo != null && (t.installmentOf ?? 0) > 1 ? `${installmentBase(t.description)}|${t.installmentOf}|${t.refYear * 12 + t.refMonth - 1 - t.installmentNo}` : null;
function spreadMarks(transactions) {
  return spreadNames(spreadOwners(transactions));
}
function spreadNames(transactions) {
  const named = /* @__PURE__ */ new Map();
  const keyOf = (t) => {
    const k = t.source === "import" && purchaseKey(t);
    return k && `${t.accountId}|${k}`;
  };
  for (const t of transactions) {
    const key = t.note && keyOf(t);
    if (key && (named.get(key)?.date ?? "") <= t.date) named.set(key, t);
  }
  if (named.size === 0) return transactions;
  return transactions.map((t) => t.note ? t : { ...t, note: named.get(keyOf(t) || "")?.note ?? null });
}
function spreadOwners(transactions) {
  const keyOf = (t) => {
    const k = purchaseKey(t);
    return k && `${t.accountId}|${k}`;
  };
  const marked = /* @__PURE__ */ new Map();
  const at = (t) => t.refYear * 12 + t.refMonth;
  for (const t of transactions) {
    const key = (t.otherPersonId || t.otherCents === 0) && keyOf(t);
    if (key && at(t) >= at(marked.get(key) ?? t)) marked.set(key, t);
  }
  if (marked.size === 0) return transactions;
  return transactions.map((t) => {
    if (t.otherPersonId || t.otherCents != null) return t;
    const from = marked.get(keyOf(t) ?? "");
    return from ? { ...t, otherPersonId: from.otherPersonId, otherCents: from.otherCents } : t;
  });
}

// src/core/invoices.ts
function projectedCardFixos(d, cardId, month, year) {
  const card = d.accounts.find((a) => a.id === cardId);
  if (!card) return [];
  const closing = card.closingDay ?? 1;
  const dueDay = card.dueDay ?? closing;
  const out = [];
  for (const offset of [1, 0, -1]) {
    const obl = new Date(year, month + offset, 1);
    const oM = obl.getMonth();
    const oY = obl.getFullYear();
    const mStart = dayOfMonthISO(oY, oM, 1);
    const mEnd = dayOfMonthISO(oY, oM + 1, 0);
    for (const r of d.recurrences) {
      if (r.accountId !== cardId || r.kind !== "expense" || !r.active) continue;
      if (r.startDate > mEnd || r.endDate && r.endDate < mStart) continue;
      const dueISO = recurrenceDueISO(oY, oM, r.day);
      const inv = resolveInvoiceRef(dueISO, closing, dueDay);
      if (inv.refMonth !== month + 1 || inv.refYear !== year) continue;
      const already = d.transactions.some((t) => t.recurrenceId === r.id && t.occMonth === oM + 1 && t.occYear === oY);
      if (already) continue;
      out.push({ recurrence: r, dueISO, amountCents: r.amountCents });
    }
  }
  return out;
}
var INSTALLMENT_STALE_MONTHS = 2;
function projectedInstallments(d, cardId, month, year) {
  const target = year * 12 + month;
  const { y, m } = isoParts(d.today);
  const indexOf = (t) => t.refYear * 12 + t.refMonth - 1;
  const parcels = d.transactions.filter((t) => t.accountId === cardId && t.source === "import" && t.kind === "expense" && t.installmentNo != null && (t.installmentOf ?? 0) > 1);
  const purchase = (t) => purchaseKey(t);
  const latest = /* @__PURE__ */ new Map();
  for (const t of parcels) latest.set(purchase(t), Math.max(latest.get(purchase(t)) ?? 0, indexOf(t)));
  return parcels.flatMap((t) => {
    const at = indexOf(t);
    const installmentNo = t.installmentNo + target - at;
    if (at !== latest.get(purchase(t)) || at >= target || at < y * 12 + m - INSTALLMENT_STALE_MONTHS || installmentNo > t.installmentOf) return [];
    if (parcels.some((o) => o.installmentNo === installmentNo && o.installmentOf === t.installmentOf && installmentBase(o.description) === installmentBase(t.description) && Math.abs(o.amountCents - t.amountCents) <= 100)) return [];
    const [ty, tm, td] = t.date.split("-").map(Number);
    return [{ last: t, installmentNo, dateISO: dayOfMonthISO(ty, tm - 1 + target - at, td) }];
  });
}
function datesOf(d, cardId, refMonth, refYear) {
  const inv = d.invoices.find((i) => i.accountId === cardId && i.refMonth === refMonth && i.refYear === refYear);
  if (inv) return inv;
  const card = d.accounts.find((a) => a.id === cardId);
  const closing = card?.closingDay ?? 1;
  return invoiceDates(refMonth, refYear, closing, card?.dueDay ?? closing);
}
function listedInvoiceView(d, cardId, month, year) {
  const refMonth = month + 1;
  const invoice = d.invoices.find((i) => i.accountId === cardId && i.refMonth === refMonth && i.refYear === year) ?? null;
  const posted = invoice ? d.transactions.filter((t) => t.cardInvoiceId === invoice.id && (t.kind === "expense" || isImportedCardCredit(t))).map((t) => t.kind === "expense" ? t : { ...t, amountCents: -t.amountCents }) : [];
  const transactionsCents = posted.reduce((s, t) => s + t.amountCents, 0);
  const { closingDate, dueDate } = datesOf(d, cardId, refMonth, year);
  const [prevMonth, prevYear] = month === 0 ? [12, year - 1] : [refMonth - 1, year];
  const prev = d.invoices.find((i) => i.accountId === cardId && i.refMonth === prevMonth && i.refYear === prevYear);
  const prevStillOpen = (!prev || prev.status === "open") && d.today <= datesOf(d, cardId, prevMonth, prevYear).closingDate;
  const parcels = invoice?.status === "paid" || invoice?.bankTotalCents != null ? [] : projectedInstallments(d, cardId, month, year);
  const postedCents = transactionsCents + parcels.reduce((s, p) => s + p.last.amountCents, 0);
  const totalCents = invoice?.bankTotalCents ?? postedCents;
  const paidCents = invoice?.status === "paid" ? totalCents : invoice?.bankPaidCents ?? 0;
  const dueCents = Math.max(0, totalCents - paidCents);
  const phase = invoice?.status === "paid" ? "paid" : d.today > dueDate ? "late" : invoice?.status === "closed" || d.today > closingDate ? "closed" : prevStillOpen ? "upcoming" : "open";
  const projected = phase === "open" || phase === "upcoming" ? projectedCardFixos(d, cardId, month, year) : [];
  const rows = [
    ...posted.map((t) => ({
      key: t.id,
      description: t.description || "—",
      name: txName(t),
      dateISO: t.date,
      amountCents: t.amountCents,
      type: t.recurrenceId ? "fixo" : "variavel",
      projected: false,
      installmentNo: t.installmentNo,
      installmentOf: t.installmentOf
    })),
    ...projected.map((p) => ({
      key: `proj:${p.recurrence.id}`,
      description: p.recurrence.description,
      name: p.recurrence.description,
      dateISO: p.dueISO,
      amountCents: p.amountCents,
      type: "previsto",
      projected: true
    })),
    ...parcels.map((p) => ({
      key: `parc:${p.last.id}`,
      description: p.last.description.replace(/\s*\d{1,2}\/\d{1,2}\s*$/, ""),
      name: txName(p.last),
      dateISO: p.dateISO,
      amountCents: p.last.amountCents,
      type: "previsto",
      projected: true,
      installmentNo: p.installmentNo,
      installmentOf: p.last.installmentOf
    }))
  ].sort((a, b) => a.dateISO < b.dateISO ? -1 : 1);
  return {
    invoice,
    status: phase === "paid" ? "paid" : phase === "open" || phase === "upcoming" ? "open" : "closed",
    refMonth,
    refYear: year,
    closingISO: closingDate,
    dueISO: dueDate,
    phase,
    totalCents,
    paidCents,
    dueCents,
    postedCents,
    projectedCents: postedCents + projected.reduce((s, p) => s + p.amountCents, 0),
    undetailedCents: 0,
    rows
  };
}
var UNDETAILED_MIN_CENTS = 100;
function computeInvoiceView(d, cardId, month, year) {
  const view = listedInvoiceView(d, cardId, month, year);
  const used = d.accounts.find((a) => a.id === cardId)?.bank?.balanceCents;
  if (used == null || view.phase === "paid" || view.phase === "upcoming" || view.invoice?.bankTotalCents != null) return view;
  const target = year * 12 + month;
  const known = d.invoices.filter((i) => i.accountId === cardId).map((i) => i.refYear * 12 + i.refMonth - 1);
  const parcels = d.transactions.filter((t) => t.accountId === cardId && t.installmentNo != null && t.installmentOf != null).map((t) => t.refYear * 12 + t.refMonth - 1 + t.installmentOf - t.installmentNo);
  let others = 0;
  for (let at = Math.min(target, ...known); at <= Math.max(target, ...known, ...parcels); at += 1) {
    if (at === target) continue;
    const other = listedInvoiceView(d, cardId, at % 12, Math.floor(at / 12));
    if (at < target && other.invoice && other.phase !== "paid" && other.invoice.bankTotalCents == null) return view;
    others += other.dueCents;
  }
  const due = used - others;
  if (due - view.dueCents < UNDETAILED_MIN_CENTS) return view;
  const paidCents = due >= view.totalCents ? 0 : view.paidCents;
  const totalCents = due + paidCents;
  const undetailedCents = totalCents - view.totalCents;
  const dueFixos = view.rows.filter((r) => r.key.startsWith("proj:") && r.dateISO <= d.today).reduce((s, r) => s + r.amountCents, 0);
  return {
    ...view,
    totalCents,
    paidCents,
    dueCents: due,
    undetailedCents,
    postedCents: view.postedCents + undetailedCents,
    projectedCents: view.projectedCents + undetailedCents - Math.min(undetailedCents, dueFixos)
  };
}
var isImportedCardCredit = (t) => t.kind === "income" && t.source === "import";

// src/core/balances.ts
function accountBalance(acc, txs, uptoISO, excludeId) {
  let total = acc.openingBalanceCents;
  for (const t of txs) {
    if (t.id === excludeId || t.accountId !== acc.id || t.status !== "cleared" || t.date > uptoISO) continue;
    if (t.kind === "income") total += t.amountCents;
    else if (t.kind === "expense") total -= t.amountCents;
    else total += t.transferCredit ? t.amountCents : -t.amountCents;
  }
  return total;
}
var spendingAccounts = (d) => d.accounts.filter((a) => a.kind !== "card" && !a.archived);
var cards = (d) => d.accounts.filter((a) => a.kind === "card" && !a.archived);
function accountBalanceCents(d, accountId, uptoISO) {
  const acc = d.accounts.find((a) => a.id === accountId);
  return acc ? accountBalance(acc, d.transactions, uptoISO ?? d.today) : 0;
}
function cashBalanceCents(d, uptoISO) {
  return spendingAccounts(d).reduce((s, a) => s + accountBalance(a, d.transactions, uptoISO ?? d.today), 0);
}

// src/lib/money.ts
var formatBRL = (cents2) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format((cents2 || 0) / 100);

// src/core/recurrences.ts
var isOnce = (r) => !!r.endDate && r.endDate === r.startDate && !r.installmentsTotal;
function aheadEntries(d) {
  const done = new Set(d.transactions.flatMap((t) => t.recurrenceId ?? []));
  return d.recurrences.filter((r) => r.active && isOnce(r) && !done.has(r.id)).sort((a, b) => a.startDate.localeCompare(b.startDate));
}
function recurrenceOccurrences(d, month, year) {
  const mStart = dayOfMonthISO(year, month, 1);
  const mEnd = dayOfMonthISO(year, month + 1, 0);
  return d.recurrences.filter((r) => r.active && r.startDate <= mEnd && (!r.endDate || r.endDate >= mStart)).map((r) => {
    const tx = d.transactions.find((t) => t.recurrenceId === r.id && t.occMonth === month + 1 && t.occYear === year);
    const acc = r.accountId ? d.accounts.find((a) => a.id === r.accountId) : null;
    let installmentNo = null;
    if (r.installmentsTotal) {
      const { y: sy, m: sm } = isoParts(r.startDate);
      installmentNo = (r.installmentsDone ?? 0) + (year - sy) * 12 + (month - sm) + 1;
    }
    return {
      recurrence: r,
      dueDateISO: recurrenceDueISO(year, month, r.day),
      txId: tx?.id ?? null,
      status: tx ? tx.status === "cleared" ? "paid" : "pending" : "none",
      amountCents: tx ? ownOfEntry(tx) : r.amountCents,
      estimatedCents: r.amountCents,
      onCard: acc?.kind === "card",
      installmentNo,
      installmentsTotal: r.installmentsTotal ?? null
    };
  }).filter((o) => o.installmentNo == null || o.installmentNo >= 1 && o.installmentNo <= (o.installmentsTotal ?? 0)).sort((a, b) => a.recurrence.day - b.recurrence.day);
}

// src/core/spending.ts
function spendFilter(accounts) {
  const cardIds = new Set(accounts.filter((a) => a.kind === "card").map((a) => a.id));
  return (t) => t.kind === "expense" && (t.status === "cleared" || cardIds.has(t.accountId));
}
function incomeFilter(accounts) {
  const cardIds = new Set(accounts.filter((a) => a.kind === "card").map((a) => a.id));
  return (t) => t.kind === "income" && t.status === "cleared" && !cardIds.has(t.accountId);
}
var incomeTx = (transactions, accounts) => ownShare(transactions.filter(incomeFilter(accounts)), accounts);
function spendTx(transactions, accounts) {
  const counts = spendFilter(accounts);
  const cardIds = new Set(accounts.filter((a) => a.kind === "card").map((a) => a.id));
  return ownShare(transactions, accounts).flatMap((t) => {
    if (counts(t)) return [t];
    return t.kind === "income" && t.source === "import" && cardIds.has(t.accountId) ? [{ ...t, amountCents: -t.amountCents }] : [];
  });
}

// src/core/budget.ts
var FIXED_SHARE = 0.5;
var EVERYDAY_SHARE = 0.3;
var SAVE_SHARE = 0.2;
var inMonth = (month, year) => (t) => t.refMonth === month + 1 && t.refYear === year;
var sum = (list2) => list2.reduce((s, t) => s + t.amountCents, 0);
function fixedIncomeCents(d, month, year) {
  return recurrenceOccurrences(d, month, year).filter((o) => o.recurrence.kind === "income").reduce((s, o) => s + o.amountCents, 0);
}
function investMoves(d, month, year) {
  return d.transactions.filter((t) => t.investMove && t.status === "cleared" && inMonth(month, year)(t)).sort((a, b) => b.date.localeCompare(a.date));
}
function investedCents(d, month, year) {
  return investMoves(d, month, year).reduce((s, t) => s + (t.transferCredit ? -t.amountCents : t.amountCents), 0);
}
function fixedFilter(d) {
  const byMonth = /* @__PURE__ */ new Map();
  const once = new Set(d.recurrences.filter(isOnce).map((r) => r.id));
  return (t) => {
    if (once.has(t.recurrenceId ?? "")) return false;
    if (!t.recurrenceId || !t.occMonth || !t.occYear) return false;
    const key = `${t.occYear}-${t.occMonth}`;
    let ids = byMonth.get(key);
    if (!ids) byMonth.set(key, ids = new Set(recurrenceOccurrences(d, t.occMonth - 1, t.occYear).flatMap((o) => o.txId ?? [])));
    return ids.has(t.id);
  };
}
function computeBudget(d, month, year) {
  const now = inMonth(month, year);
  const spend = spendTx(d.transactions, d.accounts);
  const spent = spend.filter(now);
  const received = incomeTx(d.transactions, d.accounts);
  const part = theirPart(d.accounts);
  const real = new Set([...spend, ...received, ...d.transactions.filter(part)].map((t) => t.id));
  const expected = (kind, once2 = false) => recurrenceOccurrences(d, month, year).filter((o) => o.recurrence.kind === kind && isOnce(o.recurrence) === once2 && !(kind === "expense" && o.onCard) && !(o.txId && real.has(o.txId))).reduce((s, o) => s + o.amountCents, 0);
  const isFixed = fixedFilter(d);
  const income = expected("income") + sum(received.filter(now));
  const fixedBase = fixedIncomeCents(d, month, year) || income;
  const invoices = d.accounts.filter((a) => a.kind === "card" && !a.archived && !a.otherPersonId).map((card) => computeInvoiceView(d, card.id, month, year));
  const once = new Set(d.recurrences.filter(isOnce).map((r) => `proj:${r.id}`));
  const aheadOnCard = invoices.reduce((s, v) => s + v.rows.reduce((t, r) => t + (once.has(r.key) ? r.amountCents : 0), 0), 0);
  const ahead = expected("expense", true) + aheadOnCard;
  const billsOnCard = invoices.reduce((s, v) => s + v.projectedCents - v.postedCents, 0) - aheadOnCard;
  const bills = expected("expense") + billsOnCard + sum(spent.filter(isFixed));
  const suggestedSave = Math.round(income * SAVE_SHARE);
  const saveTarget = d.saveGoalCents ?? suggestedSave;
  const theirsOf = new Map(d.transactions.flatMap((t) => {
    const theirs = part(t);
    return theirs ? [[`parc:${t.id}`, theirs.cents]] : [];
  }));
  const undetailed = invoices.reduce((s, v) => s + Math.max(0, v.totalCents - v.rows.reduce((t, r) => t + (r.projected ? theirsOf.get(r.key) ?? 0 : r.amountCents), 0)), 0);
  const everyday = sum(spent.filter((t) => !isFixed(t))) + undetailed + ahead;
  const limits = new Map(d.categoryBudgets.map((b) => [b.categoryId, b.amountCents]));
  const row = (categoryId, name) => {
    const mine = spent.filter((t) => (t.categoryId ?? null) === categoryId);
    const spentCents = Math.max(0, sum(mine));
    const limitCents = categoryId && limits.get(categoryId) || null;
    return {
      categoryId,
      name,
      spentCents,
      limitCents,
      fixedCents: Math.min(spentCents, Math.max(0, sum(mine.filter(isFixed)))),
      overCents: limitCents != null ? Math.max(0, spentCents - limitCents) : 0
    };
  };
  const used = new Set(spent.map((t) => t.categoryId ?? null));
  const rows = [
    ...d.categories.filter((c) => c.kind === "expense" && (used.has(c.id) || !c.archived && limits.get(c.id))).map((c) => row(c.id, c.name)),
    ...used.has(null) ? [row(null, "Sem categoria")] : []
  ].filter((r) => r.spentCents > 0 || r.limitCents != null).sort((a, b) => b.spentCents - a.spentCents);
  const everydayCap = Math.round(income * EVERYDAY_SHARE);
  const room = Math.max(0, Math.min(everydayCap, income - bills - saveTarget));
  return {
    incomeCents: income,
    fixedBaseCents: fixedBase,
    billsCents: bills,
    fixedCapCents: Math.round(fixedBase * FIXED_SHARE),
    everydayCapCents: everydayCap,
    saveTargetCents: saveTarget,
    suggestedSaveCents: suggestedSave,
    roomCents: room,
    everydayCents: everyday,
    undetailedCents: undetailed,
    aheadCents: ahead,
    leftCents: room - everyday,
    investedThisMonthCents: investedCents(d, month, year),
    rows
  };
}

// src/core/othersBalance.ts
function invoiceShare(d, cardId, view) {
  const user = d.accounts.find((a) => a.id === cardId)?.otherPersonId ?? null;
  const byPerson = /* @__PURE__ */ new Map();
  const mine = d.transactions.filter((t) => t.accountId === cardId && (t.otherPersonId || t.otherCents === 0));
  if (!user && mine.length === 0) return { byPerson, theirCents: 0, theirProjectedCents: 0 };
  const marked = new Map(mine.map((t) => [t.id, t]));
  const part = theirPart([]);
  let notUsers = 0;
  for (const r of view.rows) {
    if (r.key.startsWith("proj:")) continue;
    const t = marked.get(r.key.replace(/^parc:/, ""));
    if (!t) continue;
    const sign = r.amountCents < 0 ? -1 : 1;
    const theirs = part(t);
    if (theirs?.personId === user) {
      notUsers += r.amountCents - sign * theirs.cents;
      continue;
    }
    if (theirs) byPerson.set(theirs.personId, (byPerson.get(theirs.personId) ?? 0) + sign * theirs.cents);
    notUsers += r.amountCents;
  }
  if (user) byPerson.set(user, view.totalCents - notUsers);
  const theirCents = [...byPerson.values()].reduce((s, v) => s + v, 0);
  return { byPerson, theirCents, theirProjectedCents: theirCents + (user ? view.projectedCents - view.postedCents : 0) };
}
function othersBalances(d) {
  const people = (d.otherPeople ?? []).filter((p) => !p.archived);
  if (people.length === 0) return [];
  const part = theirPart(d.accounts);
  const accountOf = new Map(d.accounts.map((a) => [a.id, a]));
  const views = /* @__PURE__ */ new Map();
  const marked = new Map(d.transactions.filter((t) => t.otherPersonId).map((t) => [t.id, t]));
  const markedCards = new Set([...marked.values()].map((t) => t.accountId));
  const viewOf = (cardId, refMonth, refYear) => {
    const key = `${cardId}|${refYear}|${refMonth}`;
    const v = views.get(key) ?? computeInvoiceView(d, cardId, refMonth - 1, refYear);
    views.set(key, v);
    return v;
  };
  const outOf = (v) => v.status === "paid" && v.dueISO > d.today ? d.today : v.dueISO;
  return people.map((person) => {
    const theirCards = d.accounts.filter((a) => a.kind === "card" && a.otherPersonId === person.id);
    const entries = [];
    for (const card of theirCards) {
      for (const inv of d.invoices.filter((i) => i.accountId === card.id)) {
        const view = viewOf(card.id, inv.refMonth, inv.refYear);
        if (view.dueISO < person.since || view.phase === "upcoming") continue;
        const cents2 = invoiceShare(d, card.id, view).byPerson.get(person.id) ?? 0;
        if (cents2 !== 0) entries.push({ key: `fatura:${inv.id}`, kind: "invoice", id: card.id, dateISO: view.dueISO, outISO: outOf(view), cents: -cents2, view });
      }
    }
    for (const card of d.accounts.filter((a) => a.kind === "card" && a.otherPersonId !== person.id && markedCards.has(a.id))) {
      for (const inv of d.invoices.filter((i) => i.accountId === card.id)) {
        const view = viewOf(card.id, inv.refMonth, inv.refYear);
        if (view.dueISO < person.since || view.phase === "upcoming") continue;
        for (const r of view.rows) {
          const listed = marked.get(r.key);
          const t = listed ?? marked.get(r.key.replace(/^parc:/, ""));
          const theirs = t && part(t);
          if (!t || theirs?.personId !== person.id || theirs.cents === 0) continue;
          entries.push({
            key: listed ? t.id : `${inv.id}:${r.key}`,
            kind: "tx",
            id: t.id,
            dateISO: r.dateISO,
            outISO: outOf(view),
            cents: r.amountCents < 0 ? theirs.cents : -theirs.cents,
            tx: listed ?? { ...t, date: r.dateISO, installmentNo: r.installmentNo }
          });
        }
      }
    }
    const before = [];
    for (const t of d.transactions) {
      const theirs = part(t);
      const account = accountOf.get(t.accountId);
      if (theirs?.personId !== person.id || theirs.cents === 0 || !account || account.kind === "card" || t.status !== "cleared" || t.date > d.today) continue;
      (t.date < person.since ? before : entries).push({ key: t.id, kind: "tx", id: t.id, dateISO: t.date, outISO: t.date, cents: t.kind === "income" ? theirs.cents : -theirs.cents, tx: t });
    }
    for (const list2 of [entries, before]) list2.sort((a, b) => b.dateISO.localeCompare(a.dateISO));
    if (person.openingCents) entries.push({ key: "comeco", kind: "opening", id: person.id, dateISO: person.since, outISO: person.since, cents: person.openingCents });
    return { person, cents: entries.reduce((s, e) => s + e.cents, 0), cardIds: theirCards.map((c) => c.id), entries, before };
  });
}
var heldCents = (d) => othersBalances(d).reduce((s, b) => s + Math.max(0, b.cents), 0);

// src/core/cashAhead.ts
var HORIZON_DAYS = 35;
var LATE_EXPENSE_DAYS = 30;
var LATE_INCOME_DAYS = 5;
var invoiceLeftCents = (v) => v.dueCents + v.projectedCents - v.postedCents;
function cashPath(d, until) {
  const { y, m } = isoParts(d.today);
  const end = isoParts(until);
  const events = [];
  const add = (e) => {
    if (e.cents !== 0 && e.dateISO <= until) events.push({ ...e, key: `${e.source}:${e.id}:${e.dateISO}`, late: e.dateISO < d.today });
  };
  for (let o = -2; o <= (end.y - y) * 12 + end.m - m + 1; o += 1) {
    const ref = new Date(y, m + o, 1);
    const month = ref.getMonth();
    const year = ref.getFullYear();
    for (const card of cards(d)) {
      const v = computeInvoiceView(d, card.id, month, year);
      add({ source: "invoice", id: card.id, month, year, label: `Fatura ${accountLabel(card)}`, dateISO: v.dueISO, cents: -invoiceLeftCents(v) });
    }
    for (const occ of recurrenceOccurrences(d, month, year)) {
      if (occ.status === "paid" || occ.onCard) continue;
      const income = occ.recurrence.kind === "income";
      if (occ.dueDateISO < addDaysISO(d.today, -(income ? LATE_INCOME_DAYS : LATE_EXPENSE_DAYS))) continue;
      add({
        source: "fixo",
        id: occ.recurrence.id,
        month,
        year,
        label: occ.recurrence.description,
        dateISO: occ.dueDateISO,
        cents: income ? occ.amountCents : -occ.amountCents
      });
    }
  }
  const cardIds = new Set(cards(d).map((c) => c.id));
  for (const t of d.transactions) {
    if (t.status !== "pending" || t.kind !== "expense" || t.recurrenceId || cardIds.has(t.accountId) || t.date < d.today) continue;
    add({
      source: "scheduled",
      id: t.id,
      month: t.refMonth - 1,
      year: t.refYear,
      label: t.description || t.note ? txName(t) : "Débito agendado",
      dateISO: t.date,
      cents: -t.amountCents
    });
  }
  events.sort((a, b) => a.dateISO.localeCompare(b.dateISO) || a.cents - b.cents);
  const held = heldCents(d);
  return { startCents: cashBalanceCents(d) - held, heldCents: held, events };
}
function cashAhead(d) {
  const { startCents, heldCents: held, events } = cashPath(d, addDaysISO(d.today, HORIZON_DAYS));
  let balance = startCents;
  let freeCents = startCents;
  let tightest = 0;
  events.forEach((e, i) => {
    balance += e.cents;
    if (balance < freeCents) {
      freeCents = balance;
      tightest = i + 1;
    }
  });
  const next = events.slice(tightest).find((e) => e.cents > 0) ?? null;
  return {
    freeCents,
    startCents,
    heldCents: held,
    events: events.slice(0, tightest),
    next,
    later: events.slice(tightest).filter((e) => e !== next)
  };
}

// src/core/available.ts
var AHEAD = 3;
var BACK = 6;
var lastDayISO = (key) => new Date(Date.UTC(Math.floor(key / 12), key % 12 + 1, 0)).toISOString().slice(0, 10);
function available(d, month, year, budget) {
  const { y, m } = isoParts(d.today);
  const now = y * 12 + m;
  const at = year * 12 + month;
  if (at < now) return null;
  const b = budget ?? computeBudget(d, month, year);
  const planCents = b.incomeCents > 0 ? b.leftCents : null;
  let cashCents = null;
  let tightISO = null;
  let backISO = null;
  if (spendingAccounts(d).length > 0) {
    const from = at === now ? d.today : lastDayISO(at);
    const { startCents, events } = cashPath(d, lastDayISO(at + BACK + 1));
    const steps = [{ iso: from, cents: startCents }];
    for (const e of events) {
      const last = steps[steps.length - 1];
      if (e.dateISO < from || at !== now && e.dateISO === from) last.cents += e.cents;
      else steps.push({ iso: e.dateISO, cents: last.cents + e.cents });
    }
    const near = steps.filter((s) => s.iso <= lastDayISO(at + AHEAD));
    const tight = near.reduce((a, s) => s.cents < a.cents ? s : a);
    cashCents = tight.cents;
    tightISO = tight.iso;
    if (tight.cents <= 0) {
      for (let i = steps.length - 1; i >= 0 && steps[i].cents > 0; i -= 1) if (steps[i].iso <= lastDayISO(at + BACK)) backISO = steps[i].iso;
    }
  }
  const byCash = cashCents !== null && (planCents === null || cashCents <= 0 || cashCents < planCents);
  return { cents: byCash ? cashCents : planCents ?? 0, by: byCash ? "cash" : "plan", cashCents, tightISO, backISO, planCents };
}
function availableText(a, today, future = false) {
  const ok = a.cents > 0;
  const title2 = ok ? `Dá para gastar ${future ? "até" : "mais"} ${formatBRL(a.cents)}` : future ? "Ainda não dá para gastar" : "Não dá para gastar mais";
  const { cashCents: cash, planCents: plan } = a;
  if (ok) {
    return { ok, title: title2, text: a.by === "cash" ? `É o que sobra nas contas depois das contas fixas, faturas e parcelas.${plan !== null ? ` Pelo orçamento caberiam ${formatBRL(plan)}.` : ""}` : `É o que ainda cabe no dia a dia do mês${future ? "" : perDayText(a.cents, today)}.${cash !== null ? ` Nas contas sobram ${formatBRL(cash)}.` : ""}` };
  }
  const passed = plan !== null && plan < 0 ? formatBRL(-plan) : null;
  if (a.by === "plan") {
    return { ok, title: title2, text: `${passed ? `O dia a dia passou ${passed} do que cabia` : "O dia a dia já usou tudo que cabia"}.${cash !== null ? ` Nas contas ainda sobram ${formatBRL(cash)}, mas gastar agora tira do que é para guardar.` : ""}` };
  }
  const short = a.cents < 0 ? `Faltam ${formatBRL(-a.cents)} para as contas fixas, faturas e parcelas até ${formatDayMonthShort(a.tightISO)}.` : "O que há nas contas já está todo comprometido.";
  const back = a.backISO ? `Sem gasto novo, volta a sobrar em ${formatDayMonthShort(a.backISO)}.` : "Nos próximos meses ainda não volta a sobrar.";
  return { ok, title: title2, text: `${short} ${back}${passed ? ` O dia a dia também passou ${passed} do que cabia.` : ""}` };
}

// src/core/places.ts
var plain = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
var GENERIC = new Set("pix transferencia enviado enviada recebido recebida pelo pela pagamento de do da com em para qr code boleto compra debito credito conta automatico efetuado ted doc sem descricao".split(" "));
function placeKey(description) {
  const key = plain(merchantName(description)).replace(/[^a-z]+/g, " ").trim();
  return key.split(" ").some((w) => w.length > 2 && !GENERIC.has(w)) ? key : null;
}
function topPlaces(list2) {
  const by = /* @__PURE__ */ new Map();
  for (const t of list2) {
    const key = placeKey(givenName(t) ?? t.description);
    if (!key) continue;
    const p = by.get(key) ?? { key, name: txName(t), count: 0, cents: 0, categoryId: t.categoryId ?? null };
    by.set(key, { ...p, count: p.count + (t.amountCents > 0 ? 1 : 0), cents: p.cents + t.amountCents });
  }
  return [...by.values()].filter((p) => p.cents > 0).sort((a, b) => b.cents - a.cents);
}
var isFallback = (c) => plain(c.name).trim() === "outros";
var HINTS = [
  [/barb|cabel|salao|beaut|beleza|estetic|unha|nail|hair|perfum|cosmet/, ["Beleza", "Cuidados pessoais", "Saúde"]],
  [/farm|drog|medic|clinic|hospital|odonto|dentist|laborat|psic/, ["Saúde"]],
  [/mercad|hortifr|sacolao|acougue|atacad|feira/, ["Mercado", "Alimentação"]],
  [/restaur|lanch|pizz|burg|padar|confeit|cafe|bar\b|food|sushi|acai|sorvet|churras|delivery|doceria/, ["Restaurante", "Alimentação"]],
  [/posto|combust|gasolin/, ["Combustível", "Transporte"]],
  [/estacion|\bpark/, ["Estacionamento", "Transporte"]],
  [/uber|taxi/, ["Uber", "Transporte"]],
  [/pedagio|onibus|metro\b|auto ?pec|oficina/, ["Transporte"]],
  [/loteria|cinema|ingress|teatro|show|game|steam|parque|\bclube|buteco|festa/, ["Lazer"]],
  [/escola|curso|faculd|livrar|papelar/, ["Educação"]],
  [/present|flori/, ["Presentes"]],
  [/roupa|calcad|moda|modas|tenis|vestu/, ["Vestuário", "Roupas"]],
  [/hotel|pousada|airbnb|viage|aere/, ["Viagem", "Lazer"]],
  [/condomin|imobil|energia|\bluz\b|\bagua\b|internet|material de constr|constru/, ["Moradia", "Casa"]],
  [/loja|magaz|shop|store|bazar|variedad|utilid/, ["Compras"]]
];
var MIN_LOOSE_CENTS = 1e3;
function looseSpending(d, month, year) {
  const fallback = new Set(d.categories.filter((c) => c.kind === "expense" && isFallback(c)).map((c) => c.id));
  const known = (t) => !!t.categoryId && !fallback.has(t.categoryId);
  const locked = new Set(d.periodLocks.map((l) => `${l.refYear}-${l.refMonth}`));
  const spend = spendTx(d.transactions, d.accounts).filter((t) => t.kind === "expense" && t.amountCents > 0);
  const loose = spend.filter((t) => !known(t) && (t.refundedCents ?? 0) < t.amountCents && !t.categoryChosen && !t.recurrenceId && !locked.has(`${t.refYear}-${t.refMonth}`));
  const chosen = /* @__PURE__ */ new Map();
  for (const t of [...spend].sort((a, b) => a.date.localeCompare(b.date))) {
    const key = known(t) && placeKey(t.description);
    if (key) chosen.set(key, t.categoryId);
  }
  const guessFor = (key) => {
    if (!key) return null;
    const names = HINTS.find(([re]) => re.test(key))?.[1] ?? [];
    const byName = names.map((n) => d.categories.find((c) => c.kind === "expense" && !c.archived && plain(c.name) === plain(n))?.id).find(Boolean);
    return chosen.get(key) ?? byName ?? null;
  };
  const groups = /* @__PURE__ */ new Map();
  for (const t of loose) {
    const place2 = placeKey(t.description);
    const key = place2 ?? t.id;
    const g = groups.get(key) ?? { key, name: txName(t), txs: [], ids: [], cents: 0, guess: guessFor(place2) };
    g.ids.push(t.id);
    if (t.refMonth === month + 1 && t.refYear === year) {
      g.txs.push(t);
      g.cents += t.amountCents;
    }
    groups.set(key, g);
  }
  return [...groups.values()].filter((g) => g.cents >= MIN_LOOSE_CENTS).map((g) => ({ ...g, txs: [...g.txs].sort((a, b) => b.date.localeCompare(a.date)) })).sort((a, b) => b.cents - a.cents || a.key.localeCompare(b.key));
}
var looseCents = (list2) => list2.reduce((s, g) => s + g.cents, 0);
function categoriesFor(d, guess) {
  const uses = /* @__PURE__ */ new Map();
  for (const t of d.transactions) if (t.kind === "expense" && t.categoryId) uses.set(t.categoryId, (uses.get(t.categoryId) ?? 0) + 1);
  const rank = (c) => c.id === guess ? -1 : isFallback(c) ? 1 : 0;
  return d.categories.filter((c) => c.kind === "expense" && !c.archived).sort((a, b) => rank(a) - rank(b) || (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || a.name.localeCompare(b.name));
}

// src/core/refunds.ts
var MAX_DAYS = 180;
var NAMELESS = /^(cancelamento|estorno|devolu\S+)( parcial)?( d[ea] compra)?$/i;
function linkRefunds(transactions, accounts) {
  const cardIds = new Set(accounts.filter((a) => a.kind === "card").map((a) => a.id));
  const onCard2 = transactions.filter((t) => cardIds.has(t.accountId) && t.source === "import" && t.amountCents > 0);
  const refunds = onCard2.filter((t) => t.kind === "income").sort((a, b) => a.date.localeCompare(b.date));
  if (refunds.length === 0) return transactions;
  const purchases = onCard2.filter((t) => t.kind === "expense").map((t) => ({ t, key: placeKey(t.description) }));
  const purchaseOf = /* @__PURE__ */ new Map();
  const returned = /* @__PURE__ */ new Map();
  for (const r of refunds) {
    const nameless = NAMELESS.test(r.description.trim());
    const key = placeKey(r.description);
    if (!nameless && !key) continue;
    const found = purchases.filter((p) => p.t.accountId === r.accountId && p.t.date <= r.date && daysBetween(p.t.date, r.date) <= MAX_DAYS && (nameless ? p.t.amountCents === r.amountCents && !returned.has(p.t.id) : p.key === key && p.t.amountCents - (returned.get(p.t.id) ?? 0) >= r.amountCents)).sort((a, b) => Number(b.t.amountCents === r.amountCents) - Number(a.t.amountCents === r.amountCents) || b.t.date.localeCompare(a.t.date));
    if (found.length === 0 || nameless && new Set(found.map((p) => p.key ?? p.t.id)).size > 1) continue;
    const { t } = found[0];
    purchaseOf.set(r.id, t);
    returned.set(t.id, (returned.get(t.id) ?? 0) + r.amountCents);
  }
  return transactions.map((t) => {
    const back = returned.get(t.id);
    if (back) return { ...t, refundedCents: back };
    const p = purchaseOf.get(t.id);
    if (!p) return t;
    const unmarked = !t.otherPersonId && t.otherCents == null;
    const follows = unmarked && (p.otherCents == null || p.otherCents === 0);
    return {
      ...t,
      refundOf: p.id,
      categoryId: t.categoryChosen ? t.categoryId : p.categoryId ?? t.categoryId,
      ...follows ? { otherPersonId: p.otherPersonId, otherCents: p.otherCents } : {}
    };
  });
}
var netOfRefunds = (spend) => spend.flatMap((t) => {
  if (t.refundOf) return [];
  if (!t.refundedCents || t.amountCents <= 0) return [t];
  const amountCents = t.amountCents - t.refundedCents;
  return amountCents > 0 ? [{ ...t, amountCents }] : [];
});
var isCancelled = (t) => (t.refundedCents ?? 0) >= t.amountCents && !!t.refundedCents;

// src/core/advice.ts
var NEXT_FROM_DAY = 20;
var PACE_FROM_DAY = 6;
var MAX_CATEGORIES = 2;
var SMALL_CENTS = 8e3;
var SMALL_COUNT = 4;
var SMALL_TOTAL_CENTS = 12e3;
var MIN_SUBSCRIPTIONS = 3;
var RAISE_SHARE = 0.1;
var RAISE_CENTS = 1500;
var plain2 = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
var list = (names) => names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : names[0] ?? "";
var times = (n) => `${n} ${n === 1 ? "compra" : "compras"}`;
function perDayText(leftCents, today) {
  const { y, m, d } = isoParts(today);
  const last = new Date(y, m + 1, 0).getDate();
  return leftCents > 0 && d < last ? `, ou ${formatBRL(Math.floor(leftCents / (last - d + 1)))} por dia até o dia ${last}` : "";
}
function advice(d, budget) {
  const { y, m, d: day } = isoParts(d.today);
  const b = budget ?? computeBudget(d, m, y);
  const mes = MONTHS_PT[m].toLowerCase();
  const isFixed = fixedFilter(d);
  const spent = spendTx(d.transactions, d.accounts).filter((t) => t.refMonth === m + 1 && t.refYear === y);
  const everyday = spent.filter((t) => !isFixed(t));
  const out = [];
  const can = available(d, m, y, b);
  const canCents = can?.cents ?? 0;
  const over = !!can && (can.cashCents !== null || can.planCents !== null) && canCents <= 0;
  if (over || day >= NEXT_FROM_DAY) {
    const at = new Date(y, m + 1, 1);
    const n = computeBudget(d, at.getMonth(), at.getFullYear());
    const a = available(d, at.getMonth(), at.getFullYear(), n);
    const name = MONTHS_PT[at.getMonth()];
    if (a && a.by === "cash" && a.cents <= 0) {
      out.push({
        key: "next",
        kind: "next",
        title: `Em ${name.toLowerCase()} ainda não dá para gastar`,
        text: `Só com o que já se sabe, faltam ${formatBRL(-a.cents)} nas contas em ${formatDayMonthShort(a.tightISO)}. Compra parcelada agora aumenta isso.`
      });
    } else if (a && a.by === "cash") {
      out.push({
        key: "next",
        kind: "next",
        title: `Em ${name.toLowerCase()} dá para gastar até ${formatBRL(a.cents)}`,
        text: "É o que sobra nas contas depois das contas fixas, faturas e parcelas que já se conhecem."
      });
    } else if (n.incomeCents > 0 && n.everydayCents > 0) {
      out.push({
        key: "next",
        kind: "next",
        title: n.leftCents >= 0 ? `Em ${name.toLowerCase()} cabem só mais ${formatBRL(n.leftCents)}` : `${name} já passou ${formatBRL(-n.leftCents)} do teto`,
        text: `${formatBRL(n.everydayCents)} em parcelas e compras já caem ${n.leftCents >= 0 ? `lá, de ${formatBRL(n.roomCents)} para o dia a dia` : "lá. Segure compras parceladas até as atuais acabarem"}.`
      });
    }
  }
  if (b.incomeCents > 0 && b.billsCents > b.fixedCapCents) {
    const paidOff = d.recurrences.filter((r) => r.active && r.kind === "expense" && r.installmentsTotal && (r.installmentsDone ?? 0) + d.transactions.filter((t) => t.recurrenceId === r.id && t.status === "cleared").length >= r.installmentsTotal);
    const paidIds = new Set(paidOff.map((r) => r.id));
    const paidTx = spent.filter((t) => isFixed(t) && t.recurrenceId && paidIds.has(t.recurrenceId));
    const paidCents = paidTx.reduce((s, t) => s + t.amountCents, 0);
    const paidNames = paidOff.filter((r) => paidTx.some((t) => t.recurrenceId === r.id)).map((r) => r.description);
    const onlyLoan = paidCents > 0 && b.billsCents - paidCents <= b.fixedCapCents;
    const big = d.recurrences.filter((r) => !paidIds.has(r.id) && r.active && r.kind === "expense" && !isOnce(r) && r.startDate <= d.today && (!r.endDate || r.endDate >= d.today)).sort((a, c) => c.amountCents - a.amountCents).slice(0, 2).map((r) => r.description);
    out.push({
      key: "bills",
      kind: "bills",
      title: `Contas fixas ${formatBRL(b.billsCents - b.fixedCapCents)} acima da metade das entradas fixas`,
      text: onlyLoan ? `Foi por causa de ${list(paidNames)}: ${formatBRL(paidCents)} para quitar. Sem isso, elas cabem na metade.` : big.length > 0 ? `As que mais pesam: ${list(big)}. Veja se dá para renegociar ou encerrar alguma.` : "Veja se dá para renegociar ou encerrar alguma."
    });
  }
  const lastDay = new Date(y, m + 1, 0).getDate();
  if (canCents > 0 && day >= PACE_FROM_DAY && day < lastDay) {
    const parcels = everyday.filter((t) => (t.installmentNo ?? 1) > 1).reduce((s, t) => s + t.amountCents, 0) + b.undetailedCents + b.aheadCents;
    const perDay = Math.max(0, b.everydayCents - parcels) / day;
    const lasts = day + Math.floor(canCents / Math.max(1, perDay));
    if (lasts < lastDay) {
      out.push({
        key: "pace",
        kind: "pace",
        title: `Nesse ritmo, o dinheiro do dia a dia acaba dia ${lasts}`,
        text: `Estão saindo ${formatBRL(Math.round(perDay))} por dia. Para chegar ao fim de ${mes}, o ideal é até ${formatBRL(Math.floor(canCents / (lastDay - day + 1)))}.`
      });
    }
  }
  const free = (r) => r.spentCents - r.fixedCents;
  const loud = b.rows.filter((r) => r.categoryId && (r.overCents > 0 || over && r.limitCents == null) && !/^outros$|assinatura/.test(plain2(r.name).trim()) && free(r) > 0).sort((a, c) => c.overCents - a.overCents || free(c) - free(a)).slice(0, MAX_CATEGORIES);
  for (const r of loud) {
    const top = topPlaces(netOfRefunds(everyday.filter((t) => t.categoryId === r.categoryId)))[0];
    out.push({
      key: `category:${r.categoryId}`,
      kind: "category",
      category: { id: r.categoryId, name: r.name },
      title: r.overCents > 0 ? `${r.name}: ${formatBRL(r.overCents)} acima do limite` : `${r.name} levou ${formatBRL(free(r))} do dia a dia`,
      text: [r.limitCents != null && `O limite é ${formatBRL(r.limitCents)}.`, top ? `O que mais pesou foi ${top.name}, ${formatBRL(top.cents)}${top.count > 1 ? ` em ${times(top.count)}` : ""}.` : r.limitCents == null && "Está entre os maiores gastos do mês."].filter(Boolean).join(" ")
    });
  }
  const small = topPlaces(netOfRefunds(everyday)).find((p) => p.count >= SMALL_COUNT && p.cents >= SMALL_TOTAL_CENTS && p.cents / p.count <= SMALL_CENTS);
  if (small) {
    out.push({
      key: `place:${small.key}`,
      kind: "place",
      place: small.name,
      title: `${small.name}: ${times(small.count)}, ${formatBRL(small.cents)}`,
      text: `Dá ${formatBRL(Math.round(small.cents / small.count))} cada vez. Metade disso deixaria ${formatBRL(Math.round(small.cents / 2))} por mês no bolso.`
    });
  }
  const subs = d.categories.find((c) => c.kind === "expense" && /assinatura/.test(plain2(c.name)));
  const services = subs ? topPlaces(netOfRefunds(spent.filter((t) => t.categoryId === subs.id))) : [];
  if (subs && services.length >= MIN_SUBSCRIPTIONS) {
    const sum2 = services.reduce((s, p) => s + p.cents, 0);
    out.push({
      key: "subscriptions",
      kind: "subscriptions",
      category: { id: subs.id, name: subs.name },
      title: `${services.length} assinaturas, ${formatBRL(sum2)} no mês`,
      text: `São ${formatBRL(sum2 * 12)} por ano. As maiores: ${list(services.slice(0, 3).map((p) => p.name))}. Tem alguma que ninguém usa?`
    });
  }
  const raises = d.recurrences.filter((r) => r.active && r.kind === "expense" && !r.installmentsTotal).flatMap((r) => {
    const paid = d.transactions.filter((t) => t.recurrenceId === r.id && t.source === "import" && t.amountCents > 0 && t.date <= d.today).map((t) => ({ ...t, amountCents: ownOfEntry(t) })).filter((t) => t.amountCents > 0).sort((a, c) => c.date.localeCompare(a.date));
    const [last, ...rest] = paid;
    const before = rest.slice(0, 3);
    if (!last || before.length < 2 || last.refYear * 12 + last.refMonth < y * 12 + m) return [];
    const usual = Math.round(before.reduce((s, t) => s + t.amountCents, 0) / before.length);
    const up = last.amountCents - usual;
    return up >= RAISE_CENTS && up >= usual * RAISE_SHARE ? [{ r, up, usual, last: last.amountCents }] : [];
  }).sort((a, c) => c.up - a.up);
  if (raises[0]) {
    const { r, up, usual, last } = raises[0];
    out.push({
      key: `raise:${r.id}`,
      kind: "raise",
      title: `${r.description} subiu ${formatBRL(up)}`,
      text: `Veio ${formatBRL(last)}, e a média era ${formatBRL(usual)}. Vale conferir a conta ou pedir desconto.`
    });
  }
  const missing = b.saveTargetCents - Math.max(0, b.investedThisMonthCents);
  if (b.incomeCents > 0 && b.saveTargetCents > 0) {
    if (missing <= 0) {
      out.push({ key: "saved", kind: "saved", title: `A meta de guardar de ${mes} está cumprida`, text: `Foram ${formatBRL(b.investedThisMonthCents)} para os investimentos.` });
    } else if (!over) {
      out.push({
        key: "save",
        kind: "save",
        title: `Faltam ${formatBRL(missing)} para guardar o combinado`,
        text: "Separar logo que o salário cai funciona melhor do que esperar sobrar."
      });
    }
  }
  return out;
}

// src/core/charge.ts
var onCard = (e) => e.view || e.outISO !== e.dateISO ? 1 : 0;
function openDebts(b) {
  if (b.cents >= 0) return [];
  const oldestFirst = [...b.entries].reverse().sort((x, y) => x.outISO.localeCompare(y.outISO) || onCard(x) - onCard(y));
  const debts = oldestFirst.filter((e) => e.cents < 0).map((entry) => ({ entry, leftCents: -entry.cents }));
  let paid = 0;
  for (const e of oldestFirst.filter((x) => x.cents > 0)) {
    const bought = e.tx?.refundOf ? debts.find((x) => x.entry.tx?.id === e.tx.refundOf) : void 0;
    const used = Math.min(bought?.leftCents ?? 0, e.cents);
    if (bought) bought.leftCents -= used;
    paid += e.cents - used;
  }
  for (const x of debts) {
    const used = Math.min(x.leftCents, paid);
    x.leftCents -= used;
    paid -= used;
  }
  return debts.filter((x) => x.leftCents > 0);
}

// src/core/summary.ts
function monthSummary(d, month, year) {
  const cardIds = new Set(cards(d).map((c) => c.id));
  const refTx = d.transactions.filter((t) => t.refMonth === month + 1 && t.refYear === year);
  const incomeRealizedCents = incomeTx(refTx, d.accounts).reduce((s, t) => s + t.amountCents, 0);
  const directExpenseRealized = ownShare(refTx, d.accounts).filter((t) => t.kind === "expense" && t.status === "cleared" && !cardIds.has(t.accountId)).reduce((s, t) => s + t.amountCents, 0);
  let cardBillCents = 0;
  let cardOpenCents = 0;
  let cardPaidCents = 0;
  let projectedCardCents = 0;
  let othersPendingCents = 0;
  for (const card of cards(d)) {
    const v = computeInvoiceView(d, card.id, month, year);
    const theirs = invoiceShare(d, card.id, v);
    const ours = v.totalCents - theirs.theirCents;
    const oursOpen = theirs.theirCents === 0 ? v.dueCents : Math.max(0, Math.min(v.dueCents, ours));
    const fixosLeft = v.projectedCents - v.postedCents;
    const theirFixos = theirs.theirProjectedCents - theirs.theirCents;
    cardBillCents += ours;
    cardOpenCents += oursOpen;
    cardPaidCents += ours - oursOpen;
    projectedCardCents += fixosLeft - theirFixos;
    othersPendingCents += v.dueCents - oursOpen + theirFixos;
  }
  const occ = recurrenceOccurrences(d, month, year).filter((o) => o.status !== "paid");
  const pendingIncomeCents = occ.filter((o) => o.recurrence.kind === "income").reduce((s, o) => s + o.amountCents, 0);
  const pendingNonCardExpense = occ.filter((o) => o.recurrence.kind === "expense" && !o.onCard).reduce((s, o) => s + o.amountCents, 0);
  const pendingBoletos = refTx.filter((t) => t.kind === "expense" && t.status === "pending" && !cardIds.has(t.accountId) && !t.recurrenceId).reduce((s, t) => s + t.amountCents, 0);
  const cashBalance = cashBalanceCents(d);
  const pendingExpenseCents = pendingNonCardExpense + pendingBoletos + cardOpenCents + projectedCardCents;
  return {
    incomeRealizedCents,
    expenseRealizedCents: directExpenseRealized + cardPaidCents,
    pendingIncomeCents,
    pendingExpenseCents,
    cardBillCents,
    cardOpenCents,
    cashBalanceCents: cashBalance,
    othersPendingCents
  };
}

// src/core/projection.ts
function projection(d, horizon) {
  const { y: startYear, m: startMonth } = isoParts(d.today);
  let cash = cashBalanceCents(d) - heldCents(d);
  const rows = [];
  for (let i = 0; i <= horizon; i += 1) {
    const ref = new Date(startYear, startMonth + i, 1);
    const month = ref.getMonth();
    const year = ref.getFullYear();
    let income;
    let expense;
    let theirs = 0;
    let doneIncome = 0;
    let doneExpense = 0;
    if (i === 0) {
      const cur = monthSummary(d, month, year);
      income = cur.pendingIncomeCents;
      theirs = cur.othersPendingCents;
      const last = new Date(year, month - 1, 1);
      const lastInvoices = cards(d).reduce((s, c) => s + invoiceLeftCents(computeInvoiceView(d, c.id, last.getMonth(), last.getFullYear())), 0);
      expense = cur.pendingExpenseCents + lastInvoices;
      doneIncome = cur.incomeRealizedCents;
      doneExpense = cur.expenseRealizedCents;
    } else {
      const occ = recurrenceOccurrences(d, month, year).filter((o) => o.status !== "paid");
      income = occ.filter((o) => o.recurrence.kind === "income").reduce((s, o) => s + o.amountCents, 0);
      const fixed = occ.filter((o) => o.recurrence.kind === "expense" && !o.onCard).reduce((s, o) => s + o.amountCents, 0);
      let invoices = 0;
      for (const c of cards(d)) {
        const v = computeInvoiceView(d, c.id, month, year);
        const part = invoiceShare(d, c.id, v).theirProjectedCents;
        invoices += v.projectedCents - part;
        theirs += part;
      }
      expense = fixed + invoices;
    }
    cash += income - expense - theirs;
    rows.push({
      month,
      year,
      incomeCents: doneIncome + income,
      expenseCents: doneExpense + expense,
      cashCents: cash
    });
  }
  return rows;
}

// src/core/members.ts
var WHO_JOINT = "joint";
var WHO_NONE = "none";
function whoOf(accounts) {
  const owner = new Map(accounts.map((a) => [a.id, a.bank?.ownerId ?? null]));
  const part = theirPart(accounts);
  return (t) => {
    const theirs = part(t);
    if (theirs && theirs.cents === t.amountCents) return otherWho(theirs.personId);
    return t.shared ? WHO_JOINT : t.memberId ?? owner.get(t.accountId) ?? WHO_NONE;
  };
}

// src/core/search.ts
var monthOf = (t) => `${t.refYear}-${String(t.refMonth).padStart(2, "0")}`;
function searchTx(d, q) {
  const byId = new Map(d.transactions.map((t) => [t.id, t]));
  const fixoName = new Map(d.recurrences.map((r) => [r.id, r.description]));
  const who = whoOf(d.accounts);
  const wanted = (q.texts ?? []).map((s) => plain(s).split(/[^a-z0-9]+/).filter(Boolean)).filter((words2) => words2.length > 0);
  const words = (t) => plain([t.description, merchantName(t.description), txName(t), fixoName.get(t.recurrenceId ?? "") ?? ""].join(" "));
  const thisMonth = d.today.slice(0, 7);
  const openEnd = !q.toMonth && !q.toDate;
  const matches = (t) => {
    const month = monthOf(t);
    if (q.fromMonth && month < q.fromMonth) return false;
    if (q.toMonth && month > q.toMonth) return false;
    if (q.fromDate && t.date < q.fromDate) return false;
    if (q.toDate && t.date > q.toDate) return false;
    if (openEnd && month > thisMonth && t.date > d.today) return false;
    if (q.categoryId && t.categoryId !== q.categoryId) return false;
    if (q.accountId && t.accountId !== q.accountId) return false;
    if (q.who && who(t) !== q.who) return false;
    if (wanted.length === 0) return true;
    const bought = t.refundOf ? byId.get(t.refundOf) : void 0;
    const text = `${words(t)} ${bought ? words(bought) : ""}`;
    return wanted.some((ws) => ws.every((w) => text.includes(w)));
  };
  const expense = q.kind === "expense";
  const all = (expense ? spendTx : incomeTx)(d.transactions, d.accounts).filter(matches).sort((a, b) => b.date.localeCompare(a.date));
  const txs = all.filter((t) => t.amountCents > 0);
  const part = theirPart(d.accounts);
  const counts = (expense ? spendFilter : incomeFilter)(d.accounts);
  return {
    cents: all.reduce((s, t) => s + t.amountCents, 0),
    count: txs.filter((t) => !isCancelled(t)).length,
    txs,
    all,
    othersCents: d.transactions.filter((t) => counts(t) && matches(t)).reduce((s, t) => s + (part(t)?.cents ?? 0), 0)
  };
}
function groupTx(d, list2, by) {
  if (by === "place") return topPlaces(list2).map(({ key, name, cents: cents2, count }) => ({ key, name, cents: cents2, count }));
  const who = whoOf(d.accounts);
  const nameOf = (key) => {
    if (by === "month") {
      const { y, m } = isoParts(`${key}-01`);
      return `${MONTHS_PT[m].toLowerCase()} de ${y}`;
    }
    if (by === "category") return d.categories.find((c) => c.id === key)?.name ?? "Sem categoria";
    if (by === "account") return d.accounts.find((a) => a.id === key)?.name ?? "Outra conta";
    if (key === WHO_JOINT) return "Em conjunto";
    return d.members.find((m) => m.userId === key)?.profile?.name ?? "Sem dono";
  };
  const keyOf = (t) => by === "month" ? monthOf(t) : by === "category" ? t.categoryId ?? "" : by === "account" ? t.accountId : who(t);
  const groups = /* @__PURE__ */ new Map();
  for (const t of list2) {
    const key = keyOf(t);
    const g = groups.get(key) ?? { key, name: nameOf(key), cents: 0, count: 0 };
    g.cents += t.amountCents;
    if (t.amountCents > 0 && !isCancelled(t)) g.count += 1;
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => by === "month" ? a.key.localeCompare(b.key) : b.cents - a.cents);
}

// src/core/separate.ts
var place = (t) => merchantName(t.description).trim().toLowerCase();
function separable(entries, generalId) {
  const decided = new Set(entries.filter((t) => t.categoryChosen).map(place));
  return entries.filter((t) => t.source === "import" && t.categoryId === generalId && !t.categoryChosen && !t.recurrenceId && !decided.has(place(t)));
}
function separateByPlace(entries, generalId, specificIds) {
  const specific = new Set(specificIds);
  const known = /* @__PURE__ */ new Map();
  for (const t of entries) {
    if (t.source !== "import" || !t.categoryId || !specific.has(t.categoryId) || t.categoryChosen || t.recurrenceId) continue;
    const before = known.get(place(t));
    known.set(place(t), before === void 0 || before === t.categoryId ? t.categoryId : null);
  }
  return new Map(separable(entries, generalId).flatMap((t) => {
    const to = known.get(place(t));
    return to ? [[t.id, to]] : [];
  }));
}

// src/lib/walletRows.ts
var mapProfile = (r) => ({
  id: r.id,
  name: r.name ?? "",
  email: r.email,
  onboarding: r.onboarding ?? {}
});
var mapMember = (r) => ({
  walletId: r.wallet_id,
  userId: r.user_id,
  role: r.role,
  profile: r.profiles ? mapProfile(r.profiles) : void 0
});
var mapAccount = (r) => ({
  id: r.id,
  walletId: r.wallet_id,
  name: r.name,
  kind: r.kind,
  openingBalanceCents: Number(r.opening_balance_cents ?? 0),
  closingDay: r.closing_day,
  dueDay: r.due_day,
  creditLimitCents: r.credit_limit_cents == null ? null : Number(r.credit_limit_cents),
  archived: !!r.archived,
  otherPersonId: r.other_person_id ?? null
});
var mapOtherPerson = (r) => ({
  id: r.id,
  walletId: r.wallet_id,
  name: r.name,
  since: r.since,
  openingCents: Number(r.opening_cents ?? 0),
  archived: !!r.archived
});
var cents = (v) => v == null ? null : Number(v);
var mapBankRow = (r) => ({
  connectionId: r.connection_id,
  accountId: r.account_id ?? null,
  bankName: r.name ?? "",
  number: r.number ?? null,
  ownerId: r.bank_connections?.created_by ?? null,
  balanceCents: cents(r.balance_cents),
  limitCents: cents(r.credit_limit_cents),
  availableCents: cents(r.available_cents),
  brand: r.card_brand ?? null,
  level: r.card_level ?? null,
  importFrom: r.import_from ?? null,
  syncedAt: r.bank_connections?.last_synced_at ?? null
});
var mapCategory = (r) => ({
  id: r.id,
  walletId: r.wallet_id,
  name: r.name,
  kind: r.kind,
  icon: r.icon,
  color: r.color,
  archived: !!r.archived,
  budgetGroup: r.budget_group ?? null
});
var mapCategoryBudget = (r) => ({
  id: r.id,
  walletId: r.wallet_id,
  categoryId: r.category_id,
  amountCents: Number(r.amount_cents)
});
var mapRecurrence = (r) => ({
  id: r.id,
  walletId: r.wallet_id,
  description: r.description,
  kind: r.kind,
  amountCents: Number(r.amount_cents),
  categoryId: r.category_id,
  accountId: r.account_id,
  day: r.day,
  frequency: r.frequency,
  startDate: r.start_date,
  endDate: r.end_date,
  active: !!r.active,
  autopay: !!r.autopay,
  variableAmount: !!r.variable_amount,
  shared: !!r.shared,
  installmentsTotal: r.installments_total == null ? null : Number(r.installments_total),
  installmentsDone: Number(r.installments_done ?? 0),
  icon: r.icon ?? null
});
var mapInvoice = (r) => ({
  id: r.id,
  walletId: r.wallet_id,
  accountId: r.account_id,
  refMonth: r.ref_month,
  refYear: r.ref_year,
  closingDate: r.closing_date,
  dueDate: r.due_date,
  status: r.status,
  paidTransactionId: r.paid_transaction_id,
  bankTotalCents: r.bank_total_cents == null ? null : Number(r.bank_total_cents),
  bankPaidCents: r.bank_paid_cents == null ? null : Number(r.bank_paid_cents)
});
var mapTransaction = (r) => ({
  id: r.id,
  walletId: r.wallet_id,
  accountId: r.account_id,
  kind: r.kind,
  amountCents: Number(r.amount_cents),
  date: r.date,
  refMonth: r.ref_month,
  refYear: r.ref_year,
  status: r.status,
  description: r.description ?? "",
  categoryId: r.category_id,
  memberId: r.member_id,
  cardInvoiceId: r.card_invoice_id,
  recurrenceId: r.recurrence_id,
  occMonth: r.occ_month ?? null,
  occYear: r.occ_year ?? null,
  installmentGroup: r.installment_group,
  installmentNo: r.installment_no,
  installmentOf: r.installment_of,
  transferPeerId: r.transfer_peer_id,
  transferCredit: !!r.transfer_credit,
  investMove: !!r.invest_move,
  budgetGroup: r.budget_group ?? null,
  fixoDismissed: !!r.recurrence_unlinked_at,
  categoryChosen: !!r.category_user_at,
  otherPersonId: r.other_person_id ?? null,
  otherCents: r.other_cents == null ? null : Number(r.other_cents),
  note: r.note,
  shared: !!r.shared,
  createdBy: r.created_by,
  source: r.source ?? "app",
  splits: (r.transaction_splits ?? []).map((s) => ({
    id: s.id,
    transactionId: s.transaction_id,
    memberId: s.member_id,
    shareCents: Number(s.share_cents)
  }))
});
var mapInvestment = (r) => ({
  id: r.id,
  walletId: r.wallet_id,
  memberId: r.bank_connections?.created_by ?? null,
  name: r.name,
  issuer: r.issuer,
  balanceCents: Number(r.balance_cents),
  appliedCents: r.applied_cents == null ? null : Number(r.applied_cents),
  rate: r.rate == null ? null : Number(r.rate),
  rateType: r.rate_type,
  fixedAnnualRate: r.fixed_annual_rate == null ? null : Number(r.fixed_annual_rate),
  purchaseDate: r.purchase_date,
  dueDate: r.due_date,
  refreshedAt: r.refreshed_at
});
var mapLock = (r) => ({
  walletId: r.wallet_id,
  refMonth: r.ref_month,
  refYear: r.ref_year,
  lockedBy: r.locked_by,
  lockedAt: r.locked_at
});
function nameFromAhead(transactions, recurrences) {
  const names = new Map(recurrences.filter(isOnce).map((r) => [r.id, r.description]));
  return names.size === 0 ? transactions : transactions.map((t) => t.note || !names.has(t.recurrenceId ?? "") ? t : { ...t, note: names.get(t.recurrenceId) });
}
function toFinanceData(rows, today) {
  const accounts = attachBanks(rows.accounts.map(mapAccount), (rows.bankAccounts ?? []).map(mapBankRow));
  const recurrences = rows.recurrences.map(mapRecurrence);
  return {
    members: rows.members.map(mapMember),
    accounts,
    categories: rows.categories.map(mapCategory),
    categoryBudgets: rows.categoryBudgets.map(mapCategoryBudget),
    recurrences,
    invoices: rows.invoices.map(mapInvoice),
    transactions: linkRefunds(spreadMarks(nameFromAhead(rows.transactions.map(mapTransaction), recurrences)), accounts),
    otherPeople: (rows.otherPeople ?? []).map(mapOtherPerson),
    investments: rows.investments.map(mapInvestment),
    periodLocks: rows.periodLocks.map(mapLock),
    saveGoalCents: rows.settings?.save_goal_cents ?? null,
    today
  };
}
export {
  BANK_NAME,
  accountBalanceCents,
  accountLabel,
  advice,
  aheadEntries,
  allTheirs,
  available,
  availableText,
  bankKey,
  bankProblem,
  cards,
  cashAhead,
  categoriesFor,
  computeBudget,
  computeInvoiceView,
  groupTx,
  isCancelled,
  isOnce,
  looseCents,
  looseSpending,
  monthSummary,
  openDebts,
  othersBalances,
  projection,
  purchaseKey,
  recurrenceOccurrences,
  searchTx,
  separable,
  separateByPlace,
  spendingAccounts,
  toFinanceData,
  txName
};
