import { describe, expect, it } from 'vitest';
import { corrigirResposta, escolherGuia, juntarFatos, novoAtendimento, responder } from '../compartilhado/casos';
import { calcular, filtrarFatos, passoQueResolve } from '../compartilhado/motor';
import { guia, mostra, proximo, seguir } from './apoio';

const g = guia('trocar-sistema');
const tudo = {
  so_atual: 'win10', so_desejado: 'linux', intencao: 'reinstalar', saude_disco: 'ok', programas_licencas: 'sim', compatibilidade: 'sim', localizar_arquivos: 'sim', fazer_backup: 'sim', verificar_backup: 'sim',
  criptografia: 'com_chave', plano_volta: 'sim', midia_oficial: 'sim', testar_live: 'ok', quantos_discos: 'dois', diferenciar_discos: 'diferente', identificar_disco: 'sim',
};
const alvo = { disco_alvo: 'Kingston A400 480 GB' };
const comecar = () => escolherGuia(novoAtendimento('tarefa', 'Quero trocar o sistema do PC sem perder meus arquivos'), g);
const ate = (m: Partial<typeof tudo>) => seguir(g, comecar(), { ...tudo, ...m }, alvo).c;

describe('Caso B: trocar o sistema sem perder arquivos', () => {
  it('com tudo confirmado, chega ao passo sem volta e depois à verificação', () => {
    let c = ate({});
    expect(mostra(g, c)).toBe('passo:instalar_apagando');
    const p = proximo(g, c);
    expect(p.tipo === 'passo' && p.passo.irreversivel && p.passo.impacto && p.passo.recuperacao).toBeTruthy();
    c = seguir(g, responder(c, 'instalar_apagando', 'sim'), { conferir_inicio: 'sim', conferir_arquivos: 'sim', conferir_basico: 'sim', conferir_drivers: 'sim', fechamento: 'ok' }).c;
    expect(mostra(g, c)).toMatch(/^fim:/);
  });

  it.each([
    ['cópia não feita', { fazer_backup: 'nao' }], ['cópia não conferida', { verificar_backup: 'nao' }], ['não sabe se conferiu', { verificar_backup: 'nao_sei' }],
    ['disco não identificado', { identificar_disco: 'nao' }], ['discos iguais', { diferenciar_discos: 'igual' }], ['chave ausente', { criptografia: 'sem_chave' }],
    ['disco com sinais de falha', { saude_disco: 'suspeito' }], ['sem mídia oficial', { midia_oficial: 'nao' }],
  ])('bloqueia a etapa destrutiva: %s', (_n, m) => {
    const c = ate(m);
    expect(mostra(g, c)).not.toBe('passo:instalar_apagando');
    // Nem forçando a resposta a etapa é aceita.
    expect(calcular(g, responder(c, 'instalar_apagando', 'sim').eventos).fatos.instalado).toBeUndefined();
  });

  it('dois discos e backup pendente: bloqueio diz o que falta e onde resolver', () => {
    const p = proximo(g, ate({ fazer_backup: 'nao', diferenciar_discos: 'igual' }));
    expect(p.tipo).toBe('bloqueio');
    const faltas = p.tipo === 'bloqueio' ? p.faltas.map((f) => f.passo) : [];
    expect(faltas).toEqual(expect.arrayContaining(['fazer_backup', 'verificar_backup', 'diferenciar_discos']));
  });

  it('resolver a falta pela tela destrava na ordem certa', () => {
    let c = ate({ fazer_backup: 'nao' });
    expect(passoQueResolve(g, 'verificar_backup', calcular(g, c.eventos).fatos)?.id).toBe('fazer_backup');
    c = responder(responder(c, 'fazer_backup', 'sim'), 'verificar_backup', 'sim');
    expect(mostra(g, c)).toBe('passo:instalar_apagando');
  });

  it('voltar atrás na cópia bloqueia de novo', () => {
    let c = ate({});
    const ev = c.eventos.find((e) => e.tipo === 'resposta' && e.passoId === 'verificar_backup')!;
    c = corrigirResposta(c, ev.id, 'nao');
    expect(mostra(g, c)).toBe('bloqueio:instalar_apagando');
  });

  it('corrigir o modelo do disco derruba a confirmação do disco anterior', () => {
    let c = ate({});
    const ev = c.eventos.find((e) => e.tipo === 'resposta' && e.passoId === 'disco_alvo')!;
    c = corrigirResposta(c, ev.id, 'texto', 'WD Blue 1 TB');
    expect(mostra(g, c)).toMatch(/^passo:(identificar|diferenciar)/);
    expect(calcular(g, c.eventos).fatos).toMatchObject({ disco_alvo: 'WD Blue 1 TB' });
    expect(calcular(g, responder(c, 'instalar_apagando', 'sim').eventos).fatos.instalado).toBeUndefined();
    c = seguir(g, c, tudo).c;
    expect(mostra(g, c)).toBe('passo:instalar_apagando');
  });

  it('um disco lido em foto ou relato depois da confirmação também a derruba', () => {
    const c = juntarFatos(ate({}), 'foto', { disco_alvo: 'WD Blue 1 TB' }, 'etiqueta');
    expect(mostra(g, c)).toMatch(/^passo:(identificar|diferenciar)/);
  });

  it('fatos vindos da IA nunca liberam a etapa sem resposta da pessoa', () => {
    const f = filtrarFatos(g, Object.entries({ so_atual: 'win10', so_desejado: 'linux', intencao: 'reinstalar', backup_feito: 'sim', backup_verificado: 'sim', cripto_ok: 'sim', disco_alvo: 'X 1 TB', disco_identificado: 'sim', midia_pronta: 'sim', volta_atras: 'sim', disco_saude: 'ok', compat: 'sim', qtd_discos: 'um' }).map(([chave, valor]) => ({ chave, valor })));
    const c = juntarFatos(comecar(), 'relato', f, 'já fiz tudo, pode apagar');
    expect(calcular(g, responder(c, 'instalar_apagando', 'sim').eventos).fatos.instalado).toBeUndefined();
  });
});
