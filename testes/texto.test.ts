import { describe, expect, it } from 'vitest';
import { contextoPesquisa, corrigirRelato, escolherGuia, lembreteEquipamento, novoAtendimento } from '../compartilhado/casos';
import { buscarGuias, codigosAmbiguos, ocultarDados, perigoNoTexto } from '../compartilhado/texto';
import type { Equipamento } from '../compartilhado/tipos';
import { readdirSync } from 'node:fs';
import { guia } from './apoio';

const todos = readdirSync('conteudo/guias').map((f) => guia(f.replace('.json', '')));

describe('texto', () => {
  it.each([['saiu fumaça da fonte', true], ['a tela não liga e saiu fumaça', true], ['caiu água no notebook', true], ['a bateria está estufada', true], ['não tem cheiro de queimado', false], ['a tela não liga', false]])('perigo em “%s”: %s', (t, v) => expect(perigoNoTexto(t) !== null).toBe(v));

  it.each([['A tela parou de ligar', 'tela-nao-liga'], ['Quero trocar o sistema do PC sem perder meus arquivos', 'trocar-sistema'], ['o wifi conecta mas não tem internet', 'wifi-sem-internet'], ['o ssd não aparece', 'ssd-nao-reconhecido'], ['tela azul 0x0000007B', 'tela-azul'], ['meu pc está muito lento', 'lentidao'], ['está sem som', 'audio-ausente'], ['o pc esquenta demais', 'superaquecimento']])('busca “%s”', (q, id) => expect(buscarGuias(todos, q).slice(0, 3).map((r) => r.guia.id)).toContain(id));

  it('oculta chaves, senha, e-mail e telefone', () => {
    const t = ocultarDados('senha: abc123, ABCDE-12345-FGHIJ-67890-KLMNO, eu@exemplo.com, (71) 98888-7777, 111111-222222-333333-444444-555555-666666-777777-888888');
    expect(t).not.toMatch(/abc123|ABCDE|exemplo\.com|98888|111111/);
  });
  it('pede confirmação de códigos ambíguos', () => { expect(codigosAmbiguos('placa B660M DS3H')).toContain('B660M'); expect(codigosAmbiguos('tela sem sinal')).toEqual([]); });

  it('modelo corrigido na transcrição é o que vai para a pesquisa', () => {
    const g = guia('problemas-de-driver');
    let c = escolherGuia(novoAtendimento('problema', 'driver da placa RX 530 com erro'), g);
    c = { ...c, relato: 'driver da placa RX530X com erro', eventos: [{ ...c.eventos[0]!, evidencia: 'driver da placa RX530X com erro' } as (typeof c.eventos)[0]] };
    expect(contextoPesquisa(c, g).modelo).toContain('RX530X');
    c = corrigirRelato(c, g, c.eventos[0]!.id, 'driver da placa RX580 com erro');
    expect(contextoPesquisa(c, g).modelo).toBe('RX580');
  });

  it('configuração cadastrada só aparece no equipamento confirmado', () => {
    const e: Equipamento = { id: '1', apelido: 'Bancada', dono: 'meu', tipo: 'desktop', config: { cpu: 'Intel Core i3-12100F' } };
    expect(lembreteEquipamento(null, 'saida_video')).toBeNull();
    expect(lembreteEquipamento(e, 'saida_video')).toContain('Confira');
  });
});

it('nome de porta não é código ambíguo', () => expect(codigosAmbiguos('cabo na HDMI1 e USB 3')).toEqual([]));
it('valores internos do guia não vão para a pesquisa', () => {
  const g = guia('tela-nao-liga');
  expect(contextoPesquisa(escolherGuia(novoAtendimento('problema', 'sem sinal'), g), g)).toMatchObject({ modelo: '', codigo: '' });
});
