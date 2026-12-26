/** Guarda tudo no aparelho (IndexedDB). Se o navegador negar, usa a memória e avisa. */
const NOME = 'bancada-de-bolso';
export type Colecao = 'casos' | 'equipamentos' | 'guias' | 'treinos' | 'progresso' | 'ajustes' | 'conversas' | 'rascunhos' | 'fichas';
const COLECOES: Colecao[] = ['casos', 'equipamentos', 'guias', 'treinos', 'progresso', 'ajustes', 'conversas', 'rascunhos', 'fichas'];
const memoria = new Map<string, unknown>();
export let persistente = true;
let banco: Promise<IDBDatabase | null> | null = null;

function abrir(): Promise<IDBDatabase | null> {
  banco ??= new Promise((ok) => {
    const falhou = () => { persistente = false; ok(null); };
    try {
      const r = indexedDB.open(NOME, 2);
      r.onupgradeneeded = () => COLECOES.forEach((c) => r.result.objectStoreNames.contains(c) || r.result.createObjectStore(c));
      r.onsuccess = () => ok(r.result);
      r.onerror = falhou;
      r.onblocked = falhou;
    } catch { falhou(); }
  });
  return banco;
}
async function usar<T>(c: Colecao, modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const db = await abrir();
  if (!db) return undefined;
  return new Promise((ok, erro) => {
    const t = db.transaction(c, modo);
    const r = f(t.objectStore(c));
    t.oncomplete = () => ok(r.result);
    t.onerror = t.onabort = () => erro(t.error ?? new Error('Não foi possível gravar no aparelho.'));
  });
}
export async function gravar(c: Colecao, id: string, v: unknown): Promise<void> {
  if (await abrir()) await usar(c, 'readwrite', (s) => s.put(v, id)); else memoria.set(`${c}/${id}`, v);
}
export async function apagar(c: Colecao, id: string): Promise<void> {
  if (await abrir()) await usar(c, 'readwrite', (s) => s.delete(id)); else memoria.delete(`${c}/${id}`);
}
export async function listar<T>(c: Colecao): Promise<T[]> {
  if (await abrir()) return ((await usar(c, 'readonly', (s) => s.getAll())) as T[] | undefined) ?? [];
  return [...memoria].filter(([k]) => k.startsWith(`${c}/`)).map(([, v]) => v as T);
}
export async function ler<T>(c: Colecao, id: string): Promise<T | undefined> {
  if (await abrir()) return (await usar(c, 'readonly', (s) => s.get(id))) as T | undefined;
  return memoria.get(`${c}/${id}`) as T | undefined;
}
export async function apagarTudo(): Promise<void> {
  const db = await abrir();
  memoria.clear();
  if (db) for (const c of COLECOES) if (c !== 'guias' && c !== 'treinos' && c !== 'fichas') await usar(c, 'readwrite', (s) => s.clear());
}
