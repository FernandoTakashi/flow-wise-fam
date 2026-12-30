import { describe, expect, it } from 'vitest';
import { merchantName } from '@/lib/merchant';

describe('merchantName', () => {
  it.each([
    ['LOJA EXEMPLO SAO PAULOBRA', 'Loja Exemplo'],
    ['PADARIA DO BAIRROSANTO ANDREBRA', 'Padaria do Bairro'],
    ['SAPATARIA TESTE06/10', 'Sapataria Teste'],
    ['Livraria Teste 2/2', 'Livraria Teste'],
    ['Transferência enviada pelo Pix|FULANO DE TAL', 'Pix para Fulano de Tal'],
    ['Transferência Recebida|EMPRESA   TESTE LTDA', 'Pix de Empresa Teste LTDA'],
    ['Pagamento efetuado|BANCO TESTE SA', 'Banco Teste SA'],
    ['Pix recebido Fulana Teste', 'Pix de Fulana Teste'],
    ['PIX ENVIADO - DES: Fulana Teste 26/12 - DOCTO: 123', 'Pix para Fulana Teste'],
    ['VENCIMENTO FUNCIONARIO - DOCTO: 456', 'Vencimento Funcionario'],
    ['Apple.Com/Bill', 'Apple.Com/Bill'],
    ['Uber UBER *TRIP HELP.U', 'Uber'],
    ['ANTHROPIC* CLAUDE SUBSAN FRANCISCOUSA', 'Anthropic'],
    ['MP*LOJINHA TESTE', 'Lojinha Teste'],
    ['PAG*Padaria Teste', 'Padaria Teste'],
    ['LOJA TESTE*', 'Loja Teste'],
    ['CANCELAMENTO DE COMPRA - Hotel Teste', 'Hotel Teste'],
    ['CANCELAMENTO PARCIAL DE COMPRA - UBER *TRIP', 'Uber'],
    ['Estorno de compra', 'Estorno de compra'],
    ['', 'Sem descrição'],
  ])('%s', (raw, out) => expect(merchantName(raw)).toBe(out));

  it('débito automático mostra só a empresa, sem o número do contrato', () => {
    expect(merchantName('Débito automático DA EMPRESA S.A. 123456789')).toBe('Empresa S.A.');
    expect(merchantName('Débito automático')).toBe('Débito automático');
  });
});
