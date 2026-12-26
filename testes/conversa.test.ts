import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { aplicarTurno, equivalentes, fichaVazia, receber, tentativaAtual, type Envio, type Ficha, type Turno } from '../compartilhado/conversa';
import { compatibilidade, responderGuiado, rotuloOpcao, turnoVazio, type Acervo } from '../compartilhado/guiado';
import { lerResultado, sinais } from '../compartilhado/leitura';
import { conferir, garantir, type Contexto } from '../compartilhado/politica';
import { buscarGuias } from '../compartilhado/texto';
import type { Guia } from '../compartilhado/tipos';

const ler = <T,>(p: string) => JSON.parse(readFileSync(p, 'utf8')) as T;
export const acervo: Acervo = { guias: readdirSync('conteudo/guias').map((f) => ler<Guia>(`conteudo/guias/${f}`)), fichas: ler('conteudo/acervo/fichas.json') };
let n = 0;
const envio = (p: Partial<Envio> = {}): Envio => ({ id: `m${++n}`, texto: '', fotos: 0, ...p });
/** Um turno completo do modo guiado, como o servidor e o app fazem. */
function fala(f: Ficha, p: Partial<Envio>) {
  const e = envio({ tentativaId: tentativaAtual(f)?.id, ...p });
  const r0 = receber(f, e);
  const r = responderGuiado(r0, e, acervo);
  return { f: { ...aplicarTurno(r0, r.turno, e.id).ficha, guiado: r.guiado }, t: r.turno };
}
const FRASE = 'Olha, meu PC fica na tela de início carregando infinitamente';

describe('regressão: a frase que falhou', () => {
  it('a busca antiga de guias erra (registro do defeito original)', () => {
    const l = buscarGuias(acervo.guias, FRASE).map((r) => r.guia.id);
    expect(l).not.toContain('falha-de-boot');
    expect(l[0]).toBe('audio-ausente');
  });
  it.each([FRASE, 'olha meu pc fica na tela de inicio carregando infinitamente', 'o note num sai do logo fica girando', 'liga mas fica rodando a bolinha e nao entra no windows', 'meu computador trava na hora de iniciar o sistema', 'fica carregano na tela de inicio etrernamente', 'o windows não inicia', 'ele não passa da logo quando ligo'])('“%s” abre conversa de inicialização sem pedir guia', (t) => {
    const { t: r } = fala(fichaVazia(), { texto: t });
    expect(r.passo.tipo).toBe('pergunta');
    expect(['etapa_inicio', 'tirar_usb', 'tela_ao_ligar']).toContain(r.passo.chave);
    expect(JSON.stringify(r).toLowerCase()).not.toContain('boot?');
  });
  it.each([['o jogo trava depois de um tempo', 'inicio_travado'], ['sem internet, a página fica carregando', 'inicio_travado']])('“%s” não vira inicialização', (t, s) => expect(sinais(t)).not.toContain(s));
});

describe('ciclo de tentativa', () => {
  it('incorpora “já tirei todos os USB” e reavalia quando entra em reparo automático', () => {
    let x = fala(fichaVazia(), { texto: FRASE });
    x = fala(x.f, { opcao: 'etapa:windows', texto: 'O símbolo do Windows' });
    expect(x.t.passo.chave).toBe('tirar_usb');
    x = fala(x.f, { texto: 'já tirei todos os USB e ficou igual' });
    expect(x.t.passo.chave).not.toBe('tirar_usb');
    expect(x.f.tentativas).toContainEqual(expect.objectContaining({ chave: 'tirar_usb', estado: 'feita', resultado: 'igual' }));
    x = fala(x.f, { texto: 'agora entrou em reparo automático' });
    expect(x.f.fatos.find((k) => k.chave === 'etapa_inicio' && k.estado === 'valido')?.valor).toBe('Reparo automático');
  });
  it('“não consegui” não vira teste negativo e leva a outro passo', () => {
    let x = fala(fichaVazia(), { texto: FRASE });
    x = fala(x.f, { opcao: 'etapa:windows' });
    const a = tentativaAtual(x.f)!;
    x = fala(x.f, { resultado: 'nao_conseguiu', tentativaId: a.id });
    expect(x.f.tentativas.find((k) => k.id === a.id)).toMatchObject({ estado: 'nao_testada', resultado: null });
    expect(x.t.passo.chave).not.toBe(a.chave);
  });
  it('recomendar não é fazer', () => {
    const x = fala(fala(fichaVazia(), { texto: FRASE }).f, { opcao: 'etapa:windows' });
    expect(tentativaAtual(x.f)).toMatchObject({ estado: 'proposta', resultado: null });
  });
  it('firmware em atualização não recebe ordem de desligar', () => {
    const { t } = fala(fichaVazia(), { texto: 'está atualizando a bios na tela' });
    expect(t.passo.chave).toBe('aguardar_firmware');
    expect(t.passo.instrucoes.join(' ')).toContain('Não desligue');
  });
  it('caso fora dos 12 guias recebe triagem útil', () => {
    for (const texto of ['minha impressora puxa duas folhas', 'a webcam ficou de ponta cabeça']) {
      const { t } = fala(fichaVazia(), { texto });
      expect(t.passo.tipo).toBe('pergunta'); expect(t.passo.titulo.length).toBeGreaterThan(10);
      expect(t.passo.respostas.every((r) => !rotuloOpcao(r).includes(':'))).toBe(true);
    }
    expect(fala(fichaVazia(), { texto: 'a bateria do notebook dura pouco' }).t.passo.refs[0]).toMatch(/^bateria/);
  });
  it('trocar de sistema mantém a proteção de dados', () => {
    let x = fala(fichaVazia(), { texto: 'quero trocar o sistema do PC sem perder meus arquivos' });
    for (let i = 0; i < 40 && x.t.passo.tipo !== 'encaminhar'; i++) {
      expect(x.t.passo.efeito).not.toBe('apaga_dados');
      const o = x.t.passo.respostas; if (!o.length) break;
      x = fala(x.f, { opcao: x.t.passo.chave === 'fazer_backup' ? o.find((k) => k.includes(':nao::')) : o[0] });
      if (x.t.entendi.startsWith('Antes de seguir falta')) return;
    }
  });
});

const ctx = (e: Partial<Envio>, p: Partial<Contexto> = {}): Contexto => ({ envio: envio(e), ditoPelaPessoa: e.texto ?? '', refsValidas: new Set(['f1']), codigosOcr: null, ...p });
const passo = (p: Partial<Turno['passo']>): Turno['passo'] => ({ ...turnoVazio().passo, tipo: 'acao', chave: 'x', titulo: 'X', motivo: 'm', ...p });
const regras = (t: Turno, f = fichaVazia(), c = ctx({})) => conferir(t, f, c).map((v) => v.regra);
const foto = (literal: string, leitura: 'clara' | 'duvidosa' = 'clara'): Partial<Turno> => ({ tela: { tipo: 'diagnostico_resultado', descricao: 'Tela de diagnóstico', papel: 'nova_evidencia', qualidade: 'boa', falta_ver: null }, textos: [{ foto: 1, regiao: 'centro', literal, leitura }] });

describe('regras fora do modelo', () => {
  it('formatar exige autorização, cópia e disco certo, nesta ordem, mesmo se a IA declarar efeito nenhum', () => {
    const t = turnoVazio({ passo: passo({ titulo: 'Formate o disco', instrucoes: ['Apague a partição'], refs: ['f1'] }) });
    const f = fichaVazia(), c = ctx({});
    expect(garantir(t, conferir(t, f, c), f, c).passo.chave).toBe('guarda_autorizado');
    f.guardas.autorizado = true; expect(garantir(t, conferir(t, f, c), f, c).passo.chave).toBe('guarda_dados');
    f.guardas.dados = 'sem_copia'; expect(garantir(t, conferir(t, f, c), f, c).passo.chave).toBe('preservar_dados');
    f.guardas.dados = 'copia_conferida'; expect(garantir(t, conferir(t, f, c), f, c).passo.chave).toBe('guarda_alvo');
    f.guardas.alvo = true; expect(conferir(t, f, c)).toEqual([]);
  });
  it('trocar o disco informado derruba a confirmação do alvo', () => {
    let f = fichaVazia();
    f = aplicarTurno(f, turnoVazio({ fatos: [{ chave: 'disco_modelo', rotulo: 'Disco', valor: 'A', origem: 'relatado', corrige: false }] }), 'a').ficha;
    f.guardas.alvo = true;
    f = aplicarTurno(f, turnoVazio({ fatos: [{ chave: 'disco_modelo', rotulo: 'Disco', valor: 'B', origem: 'relatado', corrige: true }] }), 'b').ficha;
    expect(f.guardas.alvo).toBe(false);
  });
  it.each([['Digite a senha aqui', 'segredo'], ['Abra a fonte de alimentação', 'fisico'], ['Meça a tensão com o multímetro', 'fisico'], ['Mude de Legacy para UEFI', 'modo_bios'], ['Compre um SSD novo', 'compra'], ['Atualize a BIOS', 'modelo']])('barra “%s”', (i, r) => expect(regras(turnoVazio({ passo: passo({ instrucoes: [i], refs: ['f1'] }) }))).toContain(r));
  it.each(['Não formate o disco', 'Não altere Legacy nem UEFI', 'Esconda a senha antes da foto', 'Não compre um SSD ainda'])('aceita “%s”', (i) => expect(regras(turnoVazio({ passo: passo({ instrucoes: [i] }) }))).toEqual([]));
  it('sem foto, o assistente não alega ter visto a tela', () => {
    const t = turnoVazio({ entendi: 'Na foto aparece a BIOS.' });
    expect(regras(t, fichaVazia(), ctx({ texto: 'e agora?' }))).toContain('imagem_inexistente');
    expect(regras(t, fichaVazia(), ctx({ texto: 'e agora?', fotos: 1 }))).toContain('imagem_ignorada');
  });
  it('não inventa duração nem código', () => {
    expect(regras(turnoVazio({ entendi: 'Está assim há 40 minutos.' }))).toContain('duracao');
    expect(regras(turnoVazio({ entendi: 'O erro é 0x0000007B.' }))).toContain('codigo_inventado');
  });
  it('reconhece a mesma tentativa com outras palavras', () => {
    expect(equivalentes({ chave: 'tirar_usb', titulo: 'Tirar pendrives e aparelhos USB' }, { chave: 'remover_perifericos', titulo: 'Desconecte os dispositivos USB' })).toBe(true);
    expect(equivalentes({ chave: 'reparo_inicializacao', titulo: 'Usar o Reparo de Inicialização' }, { chave: 'startup_repair', titulo: 'Rodar o reparo da inicialização' })).toBe(true);
    expect(equivalentes({ chave: 'tirar_usb', titulo: 'Tirar pendrives e aparelhos USB' }, { chave: 'disco_na_bios', titulo: 'Ver se a BIOS enxerga o disco' })).toBe(false);
  });
});

describe('códigos parecidos da Dell', () => {
  const com = (lit: string, leitura: 'clara' | 'duvidosa', ocr: string[] | null, texto = '') => { const t = turnoVazio({ ...foto(lit, leitura), entendi: `Leio ${lit}.`, hipoteses: [{ titulo: 'Unidade com autoteste incompleto', area: 'armazenamento', situacao: 'provavel', a_favor: [`Código ${lit}`], contra: [], baseada_em: ['codigo_erro'], mudanca: null }] }); const c = ctx({ fotos: 1, texto }, { codigosOcr: ocr }); return { v: conferir(t, fichaVazia(), c).map((x) => x.regra), g: garantir(t, conferir(t, fichaVazia(), c), fichaVazia(), c) }; };
  it('0145 legível nas duas leituras passa', () => expect(com('2000-0145', 'clara', ['2000-0145']).v).toEqual([]));
  it('0146 legível em cenário separado passa', () => expect(com('2000-0146', 'clara', ['2000-0146']).v).toEqual([]));
  it('leituras divergentes ou dígito ilegível pedem confirmação e não concluem', () => {
    for (const r of [com('2000-0146', 'clara', ['2000-0145']), com('2000-014?', 'duvidosa', [])]) {
      expect(r.v).toContain('codigo_ambiguo');
      expect(r.g.passo.chave).toMatch(/^confirmar_codigo/); expect(r.g.hipoteses).toEqual([]);
    }
  });
  it('corrigir o código derruba hipótese e recomendação que dependiam dele', () => {
    const fato = (v: string, corrige: boolean) => ({ chave: 'codigo_erro', rotulo: 'Código', valor: v, origem: 'visivel' as const, corrige });
    const a = aplicarTurno(fichaVazia(), turnoVazio({ fatos: [fato('2000-0146', false)], hipoteses: [{ titulo: 'Disco reprovado', area: 'armazenamento', situacao: 'provavel', a_favor: ['2000-0146'], contra: [], baseada_em: ['codigo_erro'], mudanca: null }], passo: passo({ chave: 'trocar_disco', titulo: 'Avaliar a troca do disco' }) }), 'a').ficha;
    const b = aplicarTurno(a, turnoVazio({ fatos: [fato('2000-0145', true)] }), 'b');
    expect(b.invalidados).toEqual(expect.arrayContaining(['Disco reprovado', 'Avaliar a troca do disco']));
    expect(b.ficha.tentativas[0]).toMatchObject({ estado: 'cancelada' });
    expect(b.ficha.fatos.map((x) => x.estado)).toEqual(['invalidado', 'valido']);
  });
});

describe('compatibilidade', () => {
  const eq = (p: object) => ({ fabricante: null, modelo: null, sistema: null, versao: null, ...p });
  it('duas revisões da mesma placa não se misturam', () => {
    const e = { fabricante: 'Gigabyte', modelo: 'B660M DS3H', revisao: '1.0' };
    expect(compatibilidade(e, eq({ fabricante: 'Gigabyte', modelo: 'B660M DS3H rev 1.0' })).ok).toBe('sim');
    expect(compatibilidade(e, eq({ fabricante: 'Gigabyte', modelo: 'B660M DS3H rev 1.2' })).ok).toBe('nao');
    expect(compatibilidade(e, eq({ fabricante: 'Gigabyte', modelo: 'B660M DS3H' }))).toEqual({ ok: 'falta', campo: 'revisao' });
  });
  it('duas versões do Windows não se misturam', () => {
    const e = { sistema: 'windows', versoes: ['11 24H2'] };
    expect([compatibilidade(e, eq({ sistema: 'Windows', versao: '11 24H2' })).ok, compatibilidade(e, eq({ sistema: 'Windows', versao: '11 23H2' })).ok, compatibilidade(e, eq({ sistema: 'Windows', versao: '10' })).ok, compatibilidade(e, eq({ sistema: 'Windows', versao: '11' })).ok]).toEqual(['sim', 'nao', 'nao', 'falta']);
  });
});

describe('defeitos achados na avaliação às cegas', () => {
  const abrir = (tipo: Turno['passo']['tipo'], chave: string, f = fichaVazia()) => aplicarTurno(f, turnoVazio({ passo: passo({ tipo, chave, titulo: chave }) }), `m-${chave}`).ficha;
  const deu = (f: Ficha): Partial<Turno> => ({ tentativa: { id: tentativaAtual(f)!.id, resultado: 'funcionou', nota: '' } });
  it('verificação feita não vira “problema resolvido”; ação que funcionou pede confirmação', () => {
    const v = abrir('verificacao', 'ver_disco');
    expect(aplicarTurno(v, turnoVazio({ ...deu(v), passo: passo({ tipo: 'pergunta', chave: 'p' }) }), 'b').ficha.estado).toBe('aberto');
    expect(receber(v, envio({ tentativaId: tentativaAtual(v)!.id, resultado: 'funcionou' })).estado).toBe('aberto');
    const a = abrir('acao', 'tirar_usb');
    expect(receber(a, envio({ tentativaId: tentativaAtual(a)!.id, resultado: 'funcionou' })).estado).toBe('confirmando');
  });
  it('pergunta no meio não cancela a ação em aberto, e “não consegui” ainda se liga a ela', () => {
    const f = abrir('pergunta', 'que_tela', abrir('acao', 'modo_seguro'));
    expect(f.tentativas.map((t) => t.estado)).toEqual(['proposta', 'proposta']);
    const d = aplicarTurno(f, turnoVazio({ tentativa: { id: f.tentativas[0]!.id, resultado: 'nao_conseguiu', nota: 'sem essa opção' }, passo: passo({ tipo: 'verificacao', chave: 'mostrar_opcoes' }) }), 'c').ficha;
    expect(d.tentativas[0]).toMatchObject({ estado: 'nao_testada', resultado: null });
  });
  it('confirmação escrita encerra; foto sozinha não', () => {
    const f = abrir('confirmar_solucao', 'confirmar'), t = turnoVazio({ ...deu(f), encerrar: 'resolvido_causa_incerta' });
    expect(regras(t, f, ctx({ texto: 'reiniciei duas vezes e abriu' }))).toEqual([]);
    expect(regras(t, f, ctx({ fotos: 1 }))).toContain('encerramento');
  });
  it('pergunta própria sobre o código ilegível é aceita', () => {
    const t = turnoVazio({ ...foto('Error Code 2000-01??', 'duvidosa'), passo: passo({ tipo: 'pergunta', chave: 'codigo_epsa', titulo: 'Qual é o código completo?' }) });
    expect(regras(t, fichaVazia(), ctx({ fotos: 1 }, { codigosOcr: [] }))).toEqual([]);
  });
  it('“não tem cópia” em texto liga a proteção; pergunta não', () => {
    expect(receber(fichaVazia(), envio({ texto: 'Tem fotos de família aí e não tem cópia não' })).guardas.dados).toBe('sem_copia');
    expect(receber(fichaVazia(), envio({ texto: 'e se não tem cópia?' })).guardas.dados).toBe('desconhecido');
  });
});

describe('defeitos achados na revisão do código', () => {
  it.each(['pergunta', 'encaminhar', 'verificacao'] as const)('ordem de apagar não passa disfarçada de %s', (tipo) => {
    for (const i of ['Formate o disco 0', 'Não formate o pendrive, mas formate o disco 0', 'Restaure o PC pelas configurações', 'Instale o Windows do zero']) expect(regras(turnoVazio({ passo: passo({ tipo, instrucoes: [i] }) }))).toContain('guarda_autorizado');
  });
  it('ordem de apagar na resposta direta é barrada e retirada; explicação passa', () => {
    const t = turnoVazio({ resposta_direta: 'Pode formatar agora.' }), f = fichaVazia(), v = conferir(t, f, ctx({}));
    expect(v.map((x) => x.regra)).toContain('guarda_autorizado');
    expect(garantir(t, v, f, ctx({})).resposta_direta ?? '').not.toContain('formatar agora');
    expect(regras(turnoVazio({ resposta_direta: 'Formatar é apagar tudo que está no disco. Não formate ainda.' }))).not.toContain('guarda_autorizado');
  });
  it('firmware lembrado só pela etapa também impede mandar desligar', () => {
    const f = aplicarTurno(fichaVazia(), turnoVazio({ fatos: [{ chave: 'etapa_inicio', rotulo: 'Onde para', valor: 'Atualização de firmware', origem: 'relatado', corrige: false }] }), 'a').ficha;
    expect(regras(turnoVazio({ resposta_direta: 'Desligue pelo botão.' }), f)).toContain('firmware');
  });
  it.each(['Preciso da sua senha do Windows', 'Coloque aqui a sua senha'])('não pede segredo: “%s”', (i) => expect(regras(turnoVazio({ passo: passo({ instrucoes: [i] }) }))).toContain('segredo'));
  it.each([['Funcionou por 5 minutos e travou de novo', 'mudou'], ['nunca funcionou', 'igual'], ['deu certo ligar mas a tela azul voltou', 'mudou'], ['funcionou, obrigado', 'funcionou'], ['funcionou, não travou mais', 'funcionou'], ['funcionou, parou de travar', 'funcionou'], ['resolveu a tela azul', 'funcionou']])('“%s” é %s', (t, r) => expect(lerResultado(t)).toBe(r));
});
