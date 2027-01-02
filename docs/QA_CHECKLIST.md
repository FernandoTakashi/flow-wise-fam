# Checklist de QA

Roteiro manual pra rodar no ambiente de staging antes de promover pra
produção (merge em `main`). Não substitui os testes automatizados
(`npm run test`) — cobre o que eles não cobrem: fluxo real, UI, bot.

Marque com a data/quem testou ao rodar. Se algo quebrar, vira issue —
não corrige "de passagem" sem anotar o que era.

## Autenticação

- [ ] Cadastro com e-mail novo → recebe e-mail de confirmação com a cara do app
- [ ] Confirma o e-mail → entra logado, wizard de onboarding aparece
- [ ] Login com e-mail/senha errados → mensagem amigável, não trava
- [ ] "Esqueci minha senha" → tela própria, recebe e-mail, define senha nova, consegue logar com ela
- [ ] "Continuar com Google" → completa o fluxo e cai logado
- [ ] "Sair" funciona em: Ajustes → Perfil (mobile e desktop), menu "Mais" (mobile), sidebar (desktop)

## Onboarding guiado

- [ ] Wizard completo: nomear carteira → confirmar conta → convidar parceiro (pular) → conectar bot (pular) → concluir
- [ ] Dicas de primeira visita aparecem em Dashboard, Lançamentos, Fixos, Cartões — e não voltam depois de dispensadas
- [ ] Convidar parceiro de verdade (e-mail de uma conta já cadastrada) → aparece em Membros

## Lançamentos

- [ ] Criar despesa em conta de dinheiro — desconta o saldo
- [ ] Criar despesa no cartão — entra na fatura do mês certo
- [ ] Criar receita — soma no saldo
- [ ] Editar um lançamento existente (valor, conta, categoria, data)
- [ ] Excluir um lançamento
- [ ] Descrição aparece como primeiro campo do formulário e primeira coluna da lista
- [ ] Dois lançamentos na mesma data → aparecem na ordem em que foram lançados, não embaralhados
- [ ] Filtrar por conta/categoria/responsável (sozinhos e combinados) → lista bate, "Limpar filtros" volta tudo
- [ ] Buscar por um valor (ex: "150") → encontra lançamentos com esse valor
- [ ] Tentar lançar acima do saldo/limite → banco recusa com mensagem amigável
- [ ] Marcar "gasto em conjunto" → aparece certo no resumo por membro
- [ ] Botão "Lançar" da tab bar mobile abre o formulário toda vez, mesmo repetindo
- [ ] "Transferir" entre duas contas de dinheiro → debita a origem, credita o destino, não aparece em Entradas/Saídas do mês nem no Resultado
- [ ] Transferência aparece só uma vez na lista (perna de origem, com "Conta A → Conta B"), não duplicada
- [ ] Transferir mais que o saldo disponível → recusa com mensagem amigável (banco e front)
- [ ] Tentar transferir pra/de um cartão → recusa, orienta a usar "Pagar fatura"
- [ ] Excluir ("Desfazer transferência") → remove as duas pernas, saldo das duas contas volta ao normal
- [ ] Pagar fatura continua funcionando igual (saldo do cartão e da conta de origem corretos) depois da mudança de `transfer_credit`

- [ ] Cartão aberto › "Ver as N compras no Extrato" → abre o Extrato já no cartão e no mês da fatura, com a mesma quantidade
- [ ] Lançamento › Nome → troca o nome em todas as telas; "No banco" continua mostrando o original; compra parcelada leva junto as outras parcelas
- [ ] Lançamento › Uma parte é de outra pessoa → a parte sai dos gastos e entra na conta com a pessoa
- [ ] Lançamento todo de outra pessoa → sem categoria na tela, no filtro e na soma das categorias
- [ ] Compra de outra pessoa no mesmo valor de uma conta fixa → não aparece em "Isto é…?" e não é ligada sozinha
- [ ] Alguém de fora deve → na tela Agora, a linha abaixo do número diz quanto sobra ou falta se essa pessoa pagar; fatura que vence depois da próxima entrada fica em "Depois"; o número grande não muda
- [ ] Pessoa com débito de antes do começo da conta → aparece em "Antes de…"; contar um deles muda o saldo só por ele
- [ ] Extrato › Lançar antes → já diminui o que dá para gastar, aparece em "Ainda não chegou do banco" e some quando o banco registra o mesmo valor, sem duplicar
- [ ] Ajustes › Categorias › Separar os gastos do carro → cria as que faltam e move o que o banco reconhece; o que foi escolhido à mão não muda, e os meses antigos também saem de Transporte

## Fixos (recorrências)

- [ ] Criar fixo de saída e de entrada
- [ ] Dar baixa (marcar pago/recebido) — gera o lançamento certo
- [ ] Desmarcar uma baixa e marcar de novo — não duplica
- [ ] Fixo de valor variável — informar valor sem pagar, depois confirmar
- [ ] Fixo parcelado — número da parcela e "faltam X" corretos
- [ ] Chips (conta, categoria, valor variável, débito automático) não quebram feio no mobile
- [ ] Dar baixa com valor R$0,00 (campo em branco) — resolve a ocorrência (some do "a pagar"), sem exigir valor > 0
- [ ] Depois de zerar uma ocorrência, a Projeção não desconta mais aquele valor no mês nem nos meses seguintes
- [ ] Mesmo teste do zero funciona em Dashboard (dialog "Confirmar pagamento/recebimento") e em Gastos fixos

## Cartões

- [ ] Criar cartão novo (limite, fechamento, vencimento)
- [ ] Pagar fatura — gera a transferência e marca como paga
- [ ] Estornar pagamento de fatura — volta a ficar em aberto
- [ ] Fechar/reabrir fatura manualmente
- [ ] Pagar com valor real diferente do lançado (digitado no campo "Valor real da fatura") → cria um lançamento "Ajuste de fatura" (expense se maior, income se menor) e paga o valor real
- [ ] Pagar sem editar o campo → comportamento igual a antes, sem ajuste nenhum
- [ ] Mesmo fluxo testado em Dashboard e em Cartões (os dois têm o diálogo de pagar fatura)

## Orçamento (50/30/20)

- [ ] Categoria com recorrência fixa de saída vinculada aparece em Necessidade automaticamente, com badge "fixo", sem pedir classificação
- [ ] Categoria só de lançamentos variáveis aparece no bloco "Classifique N categorias" até você marcar Necessidade ou Desejo
- [ ] Renda fixa = só soma de recorrências de entrada ativas (não entra média de variável)
- [ ] Meta de Poupança = 20% da renda fixa; "Investido esse mês" soma os Investimentos com data no mês corrente
- [ ] Necessidade passando de 50% da renda → Desejo aperta (ou zera), Poupança não muda
- [ ] Desejo zerado (Necessidade + Poupança > renda) → aparece o aviso de risco na meta de Poupança
- [ ] Clicar numa categoria → abre valor destinado (editável) e, se não for fixa, o grupo (Necessidade/Desejo)
- [ ] "Usar sugestão automática" remove o valor salvo e volta a usar a média dos últimos 3 meses
- [ ] Barra de progresso por categoria e por bloco bate com o gasto real lançado no mês selecionado
- [ ] Categoria com gasto raro (1 mês em 3) sugere o valor dividido por 3, não o valor cheio do mês em que aconteceu
- [ ] Categoria fixa sugere o valor da recorrência, não a média do histórico (some um atraso/multa do histórico e a sugestão não muda)
- [ ] Lançamento de categoria Necessidade com "Orçamento" marcado como Desejo (ou vice-versa) → conta no bloco certo (Desejo/Necessidade), mesmo a categoria sendo a outra
- [ ] Badge do grupo sobrescrito aparece na lista de Lançamentos (desktop e mobile)

## Investimentos

- [ ] Criar aplicação, editar, excluir
- [ ] Rendimento estimado aparece certo no resumo

## Projeção

- [ ] Mês corrente (linha "atual") mostra Entradas/Saídas como o total do mês (realizado + ainda pendente), não só o que falta — não deve "zerar" conforme as coisas vão sendo recebidas/pagas ao longo do mês
- [ ] Saldo projetado (gráfico + coluna Total) continua batendo: soma caixa de hoje + o que falta no mês corrente, e passa os meses seguintes certinho

## Fechamento de mês

- [ ] Fechar um mês (só dono consegue)
- [ ] Botões de lançamento/receita somem/desabilitam no mês fechado
- [ ] Tentar lançar em mês fechado via API direta → trigger recusa
- [ ] Reabrir o mês — volta a liberar

## Membros e carteiras

- [ ] Convidar membro por e-mail (conta existente e inexistente — mensagens diferentes)
- [ ] Remover membro
- [ ] Criar segunda carteira, trocar entre elas
- [ ] Renomear/excluir carteira (só dono; app recusa excluir a última)

## Bot do Telegram

- [ ] Gerar link de conexão em Ajustes → Integrações, conectar
- [ ] Perguntar saldo/quanto falta pagar — resposta bate com o app
- [ ] Perguntar "quanto foi de Uber desde novembro?" → total igual ao do Extrato filtrado
- [ ] Emendar "e em dezembro?" → entende que ainda é sobre Uber
- [ ] Mandar "mercado 42,90" ou uma foto → diz que os lançamentos vêm do banco, não cria nada
- [ ] Dizer "paguei o aluguel" → marca o fixo certo
- [ ] Dizer "cadastra [descrição] [valor] todo dia [N]" → confirma e cria o fixo
- [ ] Mandar só um número depois de pedir ajuste de valor → não sequestra um lançamento novo digitado em seguida
- [ ] Lembrete diário chega (ou simular via cron manualmente)
- [ ] Autorização de um banco vencida → chega um aviso, e só repete depois de uma semana
- [ ] Menu do Telegram mostra `/resumo`, `/categorizar`, `/ajuda` e `/id`

## Dividir (despesa em grupo) — ver DIVIDIR.md

- [ ] Criar grupo pelo app → aparece em "Meus grupos", você já é membro
- [ ] Gerar convite → abrir o link em janela anônima (sem conta) → pede login/cadastro, sem opção de visitante
- [ ] "Criar uma conta" a partir do convite → confirma e-mail (ou loga direto) → volta sozinho pro convite e entra no grupo
- [ ] Abrir o mesmo link já logado → oferece entrar com a conta, um toque só
- [ ] Reabrir um link de convite que você já usou (já é membro) → vai direto pro grupo, não pede pra entrar de novo
- [ ] Nova despesa "todos" vs "selecionados" → saldo reflete só quem participou
- [ ] Nova despesa "igual" vs "valor exato" (soma tem que bater, senão avisa)
- [ ] Registrar acerto entre dois membros → saldo dos dois zera certo
- [ ] Aba Saldo mostra a simplificação (menor nº de transferências), não uma lista de todo mundo com todo mundo
- [ ] Ícone de engrenagem no título (qualquer membro) → abre "Configurações do grupo"
- [ ] Editar nome do grupo (só dono aparece o campo) → salva e reflete na hora
- [ ] "Encerrar grupo" (só dono) → pede confirmação, mostra selo "Encerrado", "Nova despesa"/"Acerto" ficam desabilitados
- [ ] "Reabrir grupo" → some o selo, botões voltam a funcionar
- [ ] Quem não é dono não vê o campo de nome nem a opção de encerrar, mas vê "Entrar no grupo do Telegram" se o grupo tiver Telegram conectado
- [ ] Fechar a tela de "entrar também no Telegram" sem clicar (ou nunca ter passado por ela) → depois consegue pegar o link de novo em Configurações do grupo → Entrar no grupo do Telegram
- [ ] Remover um membro → despesas antigas dele continuam aparecendo; ele some das próximas
- [ ] Tentar remover quem criou o grupo → recusa com mensagem clara
- [ ] `/iniciar` num grupo do Telegram novo → cria o grupo, primeiro membro registrado
- [ ] `/iniciar` de novo no mesmo grupo → avisa que já está conectado, não duplica
- [ ] `/conectar <token>` liga um grupo do Telegram a um grupo criado pelo app
- [ ] Entrar num grupo pelo site que TEM Telegram conectado → oferece "entrar no grupo do Telegram" (link individual), com opção de "agora não"
- [ ] Entrar no Telegram usando esse link individual → Carolina liga o Telegram à conta sozinha (checar em Ajustes › Integrações, ou tentar `/conectar` de novo — já devia aparecer conectado)
- [ ] Depois disso, mandar mensagem nesse grupo do Telegram → reconhecida como a MESMA pessoa do site, não vira membro duplicado
- [ ] Entrar num grupo pelo site que NÃO tem Telegram conectado → vai direto pro grupo, sem oferecer nada de Telegram
- [ ] Carolina sem permissão de admin no grupo do Telegram → botão "entrar no Telegram" não aparece (ou falha sem quebrar o resto do fluxo)
- [ ] Mandar "paguei o jantar, 180" no grupo → resumo com Confirmar/Cancelar, divide igual entre quem já apareceu
- [ ] Mandar foto de uma nota fiscal/comprovante no grupo → lê valor e estabelecimento, mesmo card de confirmação da despesa por texto
- [ ] Foto ilegível/que não é nota fiscal → avisa objetivamente, não trava nem inventa valor
- [ ] No card de confirmação (texto ou foto), tocar "✏️ Editar participantes" → lista com ✅/⬜ por membro
- [ ] Tocar num membro pra tirar da lista → card recalcula quem participa; "Pronto" volta pro card de confirmação com o texto atualizado
- [ ] Tentar tirar o último participante restante → não deixa esvaziar (sempre sobra pelo menos 1)
- [ ] Outra pessoa (não quem lançou) tentando editar participantes ou confirmar → recusa ("isso não é seu")
- [ ] "menos o Bruno" no texto já exclui direto, sem precisar abrir o editor depois
- [ ] "já paguei a Ana os 40" → vira acerto, não despesa
- [ ] "como ficou a divisão?" → responde com o saldo certo
- [ ] Mensagem de conversa normal do grupo (não relacionada a dinheiro) → Carolina fica quieta, não responde nada
- [ ] Dois membros diferentes confirmando ao mesmo tempo no mesmo grupo → não se atropelam
- [ ] Um membro tentar confirmar o botão de despesa de outro → recusa ("isso não é seu")
- [ ] Perguntar sobre carteira pessoal dentro do grupo → Carolina diz que não tem acesso ali, nunca inventa número
- [ ] Mesma pergunta de saldo no chat privado da carteira → funciona normal (confirma que os dois modos não vazam um pro outro)

## Mobile / PWA

- [ ] "Adicionar à tela inicial" no Android e no iOS — ícone e nome corretos, abre em tela cheia
- [ ] Nada colado no notch/indicador de home (safe-area)
- [ ] Todo modal de criar/editar abre como folha subindo da base no mobile

## Infra (depois de qualquer mudança em `api/`)

- [ ] `find api -type f -name "*.ts" ! -path "*/_lib/*" ! -name "_*" | wc -l` continua ≤ 12
- [ ] `/api/diag` responde ok (env vars presentes, Supabase e Telegram alcançáveis)
