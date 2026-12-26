import { describe, expect, it } from 'vitest';
import { corrigirRelato, corrigirResposta, escolherGuia, gerarResumo, juntarFatos, novoAtendimento, responder } from '../compartilhado/casos';
import { calcular, contradicoes, principais } from '../compartilhado/motor';
import { guia, mostra, seguir } from './apoio';

const g = guia('tela-nao-liga');
const comecar = (relato: string) => escolherGuia(novoAtendimento('problema', relato), g);

describe('Caso A: a tela parou de ligar', () => {
  it('monitor em HDMI 2 e cabo em HDMI 1: próximo passo é selecionar a entrada, sem trocar peça', () => {
    let c = comecar('A tela parou de ligar. O monitor está em HDMI2 e o cabo está na porta HDMI1');
    expect(calcular(g, c.eventos).fatos).toMatchObject({ entrada_monitor: 'hdmi2', entrada_cabo: 'hdmi1' });
    expect(mostra(g, c)).toBe('passo:o_que_aparece');
    c = responder(c, 'o_que_aparece', 'sem_sinal');
    expect(mostra(g, c)).toBe('passo:selecionar_entrada');
    c = responder(c, 'selecionar_entrada', 'voltou');
    expect(mostra(g, c)).toBe('passo:verificacao_final');
    c = responder(c, 'verificacao_final', 'ok');
    expect(mostra(g, c)).toBe('fim:entrada_corrigida');
    expect(gerarResumo(c, g, null)).toContain('Causa confirmada por teste');
  });

  it('se selecionar a entrada não resolver, continua com testes seguros e não conclui', () => {
    let c = comecar('sem sinal, monitor na entrada hdmi 2, cabo na hdmi 1');
    c = responder(c, 'selecionar_entrada', 'sem_mudanca');
    expect(mostra(g, c)).toMatch(/^passo:/);
    expect(calcular(g, c.eventos).hipoteses.every((h) => h.situacao !== 'confirmada')).toBe(true);
  });

  it('cabo já testado e alternativa do monitor: não repete e explica', () => {
    let c = comecar('sem sinal, monitor na entrada hdmi 1, cabo na hdmi 1');
    c = juntarFatos(c, 'relato', { cabo_testado: 'sem_mudanca' }, 'já testei outro cabo e não mudou');
    const { vistos, c: fim } = seguir(g, c, { outra_tela: 'nao_ha', pc_sinais: 'normal', saida_video: 'gpu', monitor_outra_fonte: 'nao' });
    expect(vistos).not.toContain('testar_cabo');
    expect(vistos).not.toContain('encaixe_cabo');
    expect(mostra(g, fim)).toBe('fim:monitor_defeito');
    const h = calcular(g, fim.eventos).hipoteses[0]!;
    expect(h.situacao).not.toBe('confirmada');
    expect(h.aFavor.length).toBeGreaterThan(0);
  });

  it('mostra no máximo três hipóteses e nenhuma porcentagem', () => {
    const e = calcular(g, comecar('sem sinal').eventos);
    expect(principais(e).length).toBeLessThanOrEqual(3);
    expect(JSON.stringify(g)).not.toMatch(/\d ?% (de )?(chance|certeza|probab)/i);
  });

  it('“Não sei” segue adiante sem repetir a pergunta nem inventar o fato', () => {
    let c = responder(comecar('sem sinal'), 'entrada_monitor', 'nao_sei');
    expect(mostra(g, c)).not.toBe('passo:entrada_monitor');
    expect(calcular(g, c.eventos).fatos.entrada_monitor).toBeUndefined();
  });

  it('foto que contradiz o relato gera pergunta; corrigir a resposta refaz o caminho', () => {
    let c = comecar('sem sinal, monitor na entrada hdmi 1, cabo na hdmi 1');
    expect(contradicoes(calcular(g, c.eventos), { entrada_monitor: 'hdmi2' })).toEqual([{ chave: 'entrada_monitor', antes: 'hdmi1', novo: 'hdmi2' }]);
    c = juntarFatos(c, 'foto', { entrada_monitor: 'hdmi2' }, 'Menu do monitor mostra HDMI 2');
    expect(mostra(g, c)).toBe('passo:selecionar_entrada');
    c = responder(c, 'selecionar_entrada', 'voltou');
    const id = c.eventos.at(-1)!.id;
    c = corrigirResposta(c, id, 'sem_mudanca');
    expect(mostra(g, c)).not.toBe('passo:verificacao_final');
    expect(c.eventos.at(-1)).toMatchObject({ corrigido: ['voltou'] });
  });

  it('corrigir o relato descarta os fatos do texto antigo', () => {
    let c = comecar('sem sinal, monitor na entrada hdmi 2, cabo na hdmi 1');
    c = corrigirRelato(c, g, c.eventos[0]!.id, 'sem sinal, monitor na entrada hdmi 1, cabo na hdmi 1');
    expect(calcular(g, c.eventos).fatos.entrada_monitor).toBe('hdmi1');
    expect(c.relato).toContain('hdmi 1');
  });

  it('bateria estufada interrompe antes de mandar carregar', () => {
    const c = responder(comecar('a tela do notebook não liga'), 'olhar_bateria', 'estufada');
    expect(mostra(g, c)).toBe('fim:bateria_suspeita');
  });
});
