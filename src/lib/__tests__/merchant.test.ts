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
    ['', 'Sem descrição'],
  ])('%s', (raw, out) => expect(merchantName(raw)).toBe(out));
});
