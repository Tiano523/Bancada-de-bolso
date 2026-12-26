/** Fornecedor de IA. Para trocar de fornecedor, implemente a interface Ia em outro arquivo. */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { z } from 'zod';
import {
  REGRAS, esquemaCuradoria, esquemaFoto, esquemaInterpretacao, esquemaRevisao, pedidoCuradoria, pedidoFoto,
  pedidoInterpretacao, pedidoPesquisa, pedidoRevisao, type Curadoria, type Interpretacao, type Revisao,
} from '../compartilhado/ia';
import type { Fatos, Guia, LeituraFoto, LinkPesquisa, RespostaPesquisa } from '../compartilhado/tipos';
import { esquemaTurno, type Turno } from '../compartilhado/conversa';
import { REGRAS_CONVERSA } from '../compartilhado/prompt-conversa';
import type { Banco } from './banco';
import type { Config } from './config';
import { classificarFonte } from '../compartilhado/fontes';
import { ocultarDados } from '../compartilhado/texto';

export type Contexto = { sistema?: string; modelo?: string; codigo?: string; guia?: string };
export interface PedidoTurno { texto: string; fotos: Buffer[]; anterior: Buffer | null; buscar(consulta: string): Promise<string> }
export interface Ia {
  /** Um turno da conversa. `urls` são páginas que a busca na web realmente devolveu. */
  conversar(p: PedidoTurno): Promise<{ turno: Turno; urls: { url: string; titulo: string }[] }>;
  interpretar(guias: Guia[], texto: string, atual: Guia | null, fatos: Fatos): Promise<Interpretacao>;
  lerFotos(imagens: { tipo: 'image/jpeg' | 'image/png' | 'image/webp'; base64: string }[], g: Guia | null, fatos: Fatos, momento: string): Promise<LeituraFoto>;
  pesquisar(pergunta: string, c: Contexto): Promise<RespostaPesquisa>;
  curar(g: Guia, fonte: string, dif: string): Promise<Curadoria>;
  revisar(g: Guia, fonte: string, trecho: string, prop: Pick<Curadoria, 'resumo' | 'alteracoes'>): Promise<Revisao>;
}

export class ErroIa extends Error {
  constructor(public codigo: 'limite' | 'indisponivel' | 'recusada' | 'formato' | 'configuracao', msg: string) { super(msg); }
}

/** US$ por milhão de tokens (entrada, saída). Conferido em 10/12/2026; ajuste se o preço mudar. */
const PRECOS: Record<string, [number, number]> = {
  'claude-opus-5-6': [4, 20], 'claude-sonnet-5-6': [2, 10], 'claude-haiku-5-5': [0.1, 0.5],
};
const USD_POR_BUSCA = 0.01;

type Uso = { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null; server_tool_use?: { web_search_requests: number } | null };

export class IaClaude implements Ia {
  private cliente = new Anthropic({ timeout: 120_000, maxRetries: 1 });
  constructor(private cfg: Config, private banco: Banco) {}

  private async conferirLimite() {
    const agora = new Date();
    const data = new Intl.DateTimeFormat('en-CA', { timeZone: this.cfg.fuso }).format(agora);
    const dia = await this.banco.uso(inicioDoDia(data, this.cfg.fuso));
    const mes = await this.banco.uso(inicioDoDia(`${data.slice(0, 8)}01`, this.cfg.fuso));
    if (dia.chamadas >= this.cfg.chamadasDia || dia.usd >= this.cfg.limiteDia) throw new ErroIa('limite', 'O limite diário de uso da IA foi atingido. Os guias continuam funcionando.');
    if (mes.usd >= this.cfg.limiteMes) throw new ErroIa('limite', 'O limite mensal de uso da IA foi atingido. Os guias continuam funcionando.');
  }
  private async anotar(funcao: string, modelo: string, u: Uso) {
    const [pe, ps] = PRECOS[modelo] ?? PRECOS['claude-opus-5-6']!;
    const buscas = u.server_tool_use?.web_search_requests ?? 0;
    const entrada = u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1;
    await this.banco.registrarUso({ funcao, modelo, entrada: Math.round(entrada), saida: u.output_tokens, buscas, usd: (entrada * pe + u.output_tokens * ps) / 1e6 + buscas * USD_POR_BUSCA });
  }

  private async estruturado<T extends z.ZodType>(funcao: string, formato: T, content: Anthropic.Beta.BetaContentBlockParam[], effort: 'low' | 'medium'): Promise<z.infer<T>> {
    await this.conferirLimite();
    try {
      const r = await this.cliente.beta.messages.create({
        model: this.cfg.modelo, max_tokens: 8000, system: REGRAS,
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
        output_config: { effort, format: betaZodOutputFormat(formato) },
        messages: [{ role: 'user', content }],
      });
      await this.anotar(funcao, r.model, r.usage);
      if (r.stop_reason === 'refusal') throw new ErroIa('recusada', 'A IA não respondeu a este pedido. Siga pelo guia.');
      if (r.stop_reason !== 'end_turn') throw new ErroIa('formato', 'A resposta da IA veio incompleta. Tente de novo ou preencha à mão.');
      const texto = r.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
      const v = formato.safeParse(JSON.parse(texto));
      if (!v.success) throw new ErroIa('formato', 'A resposta da IA veio fora do formato. Tente de novo ou preencha à mão.');
      return v.data;
    } catch (e) { throw traduzir(e); }
  }

  async conversar(p: PedidoTurno) {
    await this.conferirLimite();
    const imagem = (b: Buffer): Anthropic.Beta.BetaContentBlockParam => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b.toString('base64') } });
    const content: Anthropic.Beta.BetaContentBlockParam[] = [
      ...(p.anterior ? [{ type: 'text' as const, text: 'Imagem ANTERIOR, já vista:' }, imagem(p.anterior)] : []),
      ...p.fotos.flatMap((f, i) => [{ type: 'text' as const, text: `Foto nova ${i + 1}:` }, imagem(f)]), { type: 'text', text: p.texto },
    ];
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content }];
    const urls = new Map<string, string>();
    let container: string | undefined;
    try {
      for (let i = 0; i < 6; i++) {
        const r = await this.cliente.beta.messages.create({
          model: this.cfg.modelo, max_tokens: 12_000, messages, system: [{ type: 'text', text: REGRAS_CONVERSA, cache_control: { type: 'ephemeral' } }],
          betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', output_config: { effort: 'medium', format: betaZodOutputFormat(esquemaTurno) },
          tools: [
            { name: 'buscar_acervo', description: 'Procura no acervo técnico revisado por código de erro, modelo, versão ou sintoma. Devolve trechos com id e link.', input_schema: { type: 'object', properties: { consulta: { type: 'string', description: 'Termos técnicos, em português e inglês. Sem dados pessoais.' } }, required: ['consulta'], additionalProperties: false }, strict: true },
            { type: 'web_search_20260318', name: 'web_search', max_uses: 2, user_location: { type: 'approximate', country: 'BR', timezone: this.cfg.fuso } },
          ],
          ...(container ? { container } : {}),
        });
        await this.anotar('conversa', r.model, r.usage);
        container = r.container?.id ?? container;
        for (const b of r.content) if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const x of b.content) if (x.url.startsWith('https://')) urls.set(x.url, x.title);
        if (r.stop_reason === 'refusal') throw new ErroIa('recusada', 'A IA não respondeu a esta mensagem.');
        if (r.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: r.content }); continue; }
        if (r.stop_reason === 'tool_use') {
          const usos = r.content.filter((b) => b.type === 'tool_use');
          messages.push({ role: 'assistant', content: r.content }, { role: 'user', content: await Promise.all(usos.map(async (b) => ({ type: 'tool_result' as const, tool_use_id: b.id, content: await p.buscar(ocultarDados(String((b.input as { consulta?: unknown }).consulta ?? '')).slice(0, 400)) }))) });
          continue;
        }
        if (r.stop_reason !== 'end_turn') throw new ErroIa('formato', 'A resposta da IA veio incompleta.');
        const v = esquemaTurno.safeParse(JSON.parse(r.content.map((b) => (b.type === 'text' ? b.text : '')).join('')));
        if (!v.success) throw new ErroIa('formato', 'A resposta da IA veio fora do formato.');
        return { turno: v.data, urls: [...urls].map(([url, titulo]) => ({ url, titulo })) };
      }
      throw new ErroIa('indisponivel', 'A IA demorou demais para concluir.');
    } catch (e) { throw traduzir(e); }
  }

  interpretar(guias: Guia[], texto: string, atual: Guia | null, fatos: Fatos) {
    return this.estruturado('interpretar', esquemaInterpretacao, [{ type: 'text', text: pedidoInterpretacao(guias, texto, atual, fatos) }], 'low');
  }
  lerFotos(imagens: { tipo: 'image/jpeg' | 'image/png' | 'image/webp'; base64: string }[], g: Guia | null, fatos: Fatos, momento: string): Promise<LeituraFoto> {
    return this.estruturado('fotos', esquemaFoto, [
      ...imagens.flatMap((im, i): Anthropic.Beta.BetaContentBlockParam[] => [
        { type: 'text', text: `Foto ${i + 1}:` },
        { type: 'image', source: { type: 'base64', media_type: im.tipo, data: im.base64 } },
      ]),
      { type: 'text', text: pedidoFoto(g, fatos, momento, imagens.length) },
    ], 'medium');
  }
  curar(g: Guia, fonte: string, dif: string) {
    return this.estruturado('curadoria', esquemaCuradoria, [{ type: 'text', text: pedidoCuradoria(g, fonte, dif) }], 'low');
  }
  revisar(g: Guia, fonte: string, trecho: string, prop: Pick<Curadoria, 'resumo' | 'alteracoes'>) {
    return this.estruturado('revisao', esquemaRevisao, [{ type: 'text', text: pedidoRevisao(g, fonte, trecho, prop) }], 'medium');
  }

  async pesquisar(pergunta: string, c: Contexto): Promise<RespostaPesquisa> {
    await this.conferirLimite();
    try {
      const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: pedidoPesquisa(pergunta, c) }];
      const blocos: Anthropic.Beta.BetaContentBlock[] = [];
      let container: string | undefined;
      for (let i = 0; i < 4; i++) {
        const r = await this.cliente.beta.messages.create({
          model: this.cfg.modelo, max_tokens: 8000, system: REGRAS, messages,
          betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
          output_config: { effort: 'low' },
          tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 4, user_location: { type: 'approximate', country: 'BR', timezone: this.cfg.fuso } }],
          ...(container ? { container } : {}),
        });
        await this.anotar('pesquisa', r.model, r.usage);
        blocos.push(...r.content);
        container = r.container?.id ?? container;
        if (r.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: r.content }); continue; }
        if (r.stop_reason === 'refusal') throw new ErroIa('recusada', 'A pesquisa não foi feita: a IA não respondeu a este pedido.');
        if (r.stop_reason !== 'end_turn') throw new ErroIa('formato', 'A pesquisa veio incompleta. Tente uma pergunta mais curta.');
        return montarPesquisa(blocos);
      }
      throw new ErroIa('indisponivel', 'A pesquisa demorou demais. Tente de novo.');
    } catch (e) { throw traduzir(e); }
  }
}

/** Só viram link as páginas citadas pela busca. Endereços soltos no texto são retirados. */
export function montarPesquisa(blocos: Anthropic.Beta.BetaContentBlock[]): RespostaPesquisa {
  const datas = new Map<string, string | null>();
  const citados = new Map<string, string>();
  const ultimo = blocos.findLastIndex((b) => b.type === 'web_search_tool_result');
  let texto = '';
  blocos.forEach((b, i) => {
    if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const r of b.content) datas.set(r.url, r.page_age);
    if (b.type === 'text' && i > ultimo) {
      texto += b.text;
      for (const c of b.citations ?? []) if (c.type === 'web_search_result_location') citados.set(c.url, c.title ?? c.url);
    }
  });
  const hoje = new Date().toISOString();
  const links: LinkPesquisa[] = [...citados].filter(([u]) => /^https:\/\//.test(u)).map(([url, titulo]) => ({ url, titulo, ...classificarFonte(url), data: datas.get(url) ?? null, consultadoEm: hoje }));
  const limpo = texto.replace(/https?:\/\/[^\s)\]]+/g, (u) => (citados.has(u.replace(/[.,;]$/, '')) ? u : '[endereço não verificado]')).trim();
  return { texto: limpo, links, semFonte: links.length === 0 };
}

function traduzir(e: unknown): ErroIa {
  if (e instanceof ErroIa) return e;
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return new ErroIa('configuracao', 'A chave da IA foi recusada. Confira o arquivo .env do servidor.');
  if (e instanceof Anthropic.RateLimitError) return new ErroIa('indisponivel', 'O serviço de IA está ocupado. Tente em um minuto ou siga pelo guia.');
  if (e instanceof Anthropic.BadRequestError) { console.error('[ia]', e.message); return new ErroIa('formato', 'O serviço de IA não aceitou o pedido. Siga pelo guia ou preencha à mão.'); }
  if (e instanceof SyntaxError) return new ErroIa('formato', 'A resposta da IA veio fora do formato. Tente de novo ou preencha à mão.');
  console.error('[ia]', e instanceof Error ? e.message : e);
  return new ErroIa('indisponivel', 'O serviço de IA não respondeu. O atendimento continua pelo guia.');
}

/** Instante UTC em que começa o dia informado (AAAA-MM-DD) no fuso. */
export function inicioDoDia(data: string, fuso: string): string { return instanteLocal(data, '00:00', fuso).toISOString(); }
export function instanteLocal(data: string, hora: string, fuso: string): Date {
  const palpite = new Date(`${data}T${hora}:00Z`);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: fuso, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(palpite).map((x) => [x.type, x.value]));
  const la = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
  return new Date(palpite.getTime() - (la - palpite.getTime()));
}
