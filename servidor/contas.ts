import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Conexao } from './sql';

export interface Usuario { id: string; login: string; curador: boolean }
export class ErroConta extends Error { constructor(msg: string, public status: 400 | 401 | 403 | 409 | 429) { super(msg); } }
const derivar = promisify(scrypt) as (s: string, sal: Buffer, n: number) => Promise<Buffer>;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const guardar = async (senha: string) => { const sal = randomBytes(16); return `${sal.toString('hex')}:${(await derivar(senha, sal, 32)).toString('hex')}`; };
async function confere(senha: string, salvo: string): Promise<boolean> { const [sal, h] = salvo.split(':'); return timingSafeEqual(await derivar(senha, Buffer.from(sal!, 'hex'), 32), Buffer.from(h!, 'hex')); }
const FALSA = `${'00'.repeat(16)}:${'00'.repeat(32)}`;

async function abrirSessao(c: Conexao, usuarioId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await c.q('DELETE FROM sessoes WHERE expira_em < now()');
  await c.q("INSERT INTO sessoes(token,usuario_id,expira_em) VALUES($1,$2,now() + interval '90 days')", [sha(token), usuarioId]);
  return token;
}
/** Criar conta exige o código de convite do servidor. A primeira conta cuida da revisão do acervo. */
export async function criarConta(c: Conexao, login: string, senha: string): Promise<{ token: string; usuario: Usuario }> {
  const h = await guardar(senha), id = randomUUID();
  const r = (await c.q('INSERT INTO usuarios(id,login,senha,curador) SELECT $1,$2,$3, NOT EXISTS(SELECT 1 FROM usuarios) ON CONFLICT(login) DO NOTHING RETURNING curador', [id, login.toLowerCase(), h]))[0];
  if (!r) throw new ErroConta('Esse nome de usuário já existe.', 409);
  return { token: await abrirSessao(c, id), usuario: { id, login: login.toLowerCase(), curador: r.curador } };
}
export async function entrar(c: Conexao, login: string, senha: string): Promise<{ token: string; usuario: Usuario }> {
  const u = (await c.q('SELECT * FROM usuarios WHERE login=$1', [login.toLowerCase()]))[0];
  // Confere mesmo sem usuário, para o tempo de resposta não revelar quem existe.
  if (!(await confere(senha, u?.senha ?? FALSA)) || !u) throw new ErroConta('Usuário ou senha incorretos.', 401);
  return { token: await abrirSessao(c, u.id), usuario: { id: u.id, login: u.login, curador: u.curador } };
}
export async function quem(c: Conexao, token: string): Promise<Usuario | null> {
  if (!token) return null;
  return (await c.q<Usuario>('SELECT u.id, u.login, u.curador FROM sessoes s JOIN usuarios u ON u.id=s.usuario_id WHERE s.token=$1 AND s.expira_em > now()', [sha(token)]))[0] ?? null;
}
export const sair = (c: Conexao, token: string) => c.q('DELETE FROM sessoes WHERE token=$1', [sha(token)]);
/** Apaga a conta e, em cascata, sessões, equipamentos, atendimentos, mensagens e fotos. */
export async function apagarConta(c: Conexao, u: Usuario, senha: string) {
  const r = (await c.q('SELECT senha FROM usuarios WHERE id=$1', [u.id]))[0];
  if (!r || !(await confere(senha, r.senha))) throw new ErroConta('Senha incorreta.', 403);
  await c.q('DELETE FROM usuarios WHERE id=$1', [u.id]);
}

const tentativas = new Map<string, { n: number; ate: number }>();
/** shortcut: contagem na memória de um processo; com vários servidores, levar para o banco. */
export function limitar(chave: string, max = 10, janelaMs = 15 * 60_000) {
  const t = tentativas.get(chave), agora = Date.now();
  if (tentativas.size > 5000) for (const [k, v] of tentativas) if (v.ate < agora) tentativas.delete(k);
  if (!t || t.ate < agora) { tentativas.set(chave, { n: 1, ate: agora + janelaMs }); return; }
  if (++t.n > max) throw new ErroConta('Muitas tentativas. Espere 15 minutos.', 429);
}
