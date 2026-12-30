import { describe, expect, it } from 'vitest';
import { iconFor } from '../icons';

describe('ícone pelo nome', () => {
  it('reconhece o comum, sem ligar pra acento', () => {
    const cases = { 'Estacionamento Prédio': 'estacionamento', 'Seguro de Vida': 'seguro', 'Plano Saúde': 'saude', 'Conta Luz': 'luz', Aluguel: 'casa', 'TV da sala': 'tv', Claro: 'celular', Empréstimo: 'emprestimo', Imposto: 'banco' };
    for (const [name, key] of Object.entries(cases)) expect(iconFor(name)?.key, name).toBe(key);
  });
  it('o escolhido vale mais; sem nome conhecido, tenta a categoria', () => {
    expect(iconFor('Aluguel', 'pet')?.key).toBe('pet');
    expect(iconFor('Xyz', null, 'Saúde')?.key).toBe('saude');
    expect(iconFor('Xyz')).toBeUndefined();
  });
});
