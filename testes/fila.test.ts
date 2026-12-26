/** Fila do aparelho: o armazenamento e o servidor são trocados por mapas em memória. O caminho real é exercitado no percurso Android. */
import { beforeEach, expect, it, vi } from 'vitest';
import { fichaVazia } from '../compartilhado/conversa';

const banco = vi.hoisted(() => new Map<string, any>());
const { falar, caso } = vi.hoisted(() => ({ falar: vi.fn(), caso: vi.fn() }));
vi.mock('../app/src/nucleo/armazenamento', () => {
  return { ler: async (_: string, id: string) => banco.get(id), listar: async () => [...banco.values()], gravar: async (_: string, id: string, v: unknown) => { banco.set(id, v); } };
});
vi.mock('../app/src/nucleo/ponte', () => ({ api: { falar, caso }, token: { ler: () => 't' }, ErroPonte: class extends Error { constructor(m: string, public codigo: string, public status = 0) { super(m); } } }));
const { baixar, subirTudo } = await import('../app/src/nucleo/conversas');
const { ErroPonte } = await import('../app/src/nucleo/ponte');

const msg = (id: string, estado: string) => ({ id, envio: { id, texto: id, fotos: 0 }, turno: null, modo: null, aviso: null, em: '2026-01-01T00:00:00.000Z', fotos: [], refs: [], estado });
const conversa = (id: string, ...mensagens: object[]) => banco.set(id, { id, titulo: id, ficha: fichaVazia(), criadoEm: '', atualizadoEm: '', mensagens });
const doServidor = (...ids: string[]) => ({ titulo: 's', ficha: fichaVazia(), criadoEm: '', atualizadoEm: '', mensagens: ids.map((id, ordem) => ({ ...msg(id, ''), ordem, situacao: 'respondida' })) });
beforeEach(() => { banco.clear(); falar.mockReset(); caso.mockReset(); });

it('baixar a conversa não apaga o que o servidor não recebeu', async () => {
  conversa('c', msg('a', 'ok'), msg('b', 'erro'));
  caso.mockResolvedValue(doServidor('a'));
  expect((await baixar('c')).mensagens.map((m) => m.id)).toEqual(['a', 'b']);
});
it('mensagem recusada de vez vira erro visível e não trava as outras conversas', async () => {
  conversa('c1', msg('ruim', 'pendente')); conversa('c2', msg('boa', 'pendente'));
  falar.mockImplementation(async (_: string, e: { id: string }) => { if (e.id === 'ruim') throw new ErroPonte('Pedido inválido.', 'pedido', 400); return {}; });
  caso.mockImplementation(async (id: string) => { if (id === 'c1') throw new ErroPonte('não achado', 'rota', 404); return doServidor('boa'); });
  expect(await subirTudo()).toBe(true);
  expect(banco.get('c1').mensagens[0]).toMatchObject({ estado: 'erro', erro: 'O servidor recusou: Pedido inválido.' });
  expect(banco.get('c2').mensagens[0].estado).toBe('ok');
});
