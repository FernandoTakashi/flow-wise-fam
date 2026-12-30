// O Supabase devolve no máximo 1.000 linhas por consulta, sem avisar que cortou.
// Toda lista de lançamentos passa por aqui e vem página a página.
const PAGE = 1000;

/** A consulta precisa ter ordem estável (termine com `.order('id')`), senão uma linha pode repetir ou sumir. */
export async function selectAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (;;) {
    const r = await page(out.length, out.length + PAGE - 1);
    if (r.error) throw r.error;
    const rows = (r.data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}
