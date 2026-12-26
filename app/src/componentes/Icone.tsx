const D: Record<string, string> = {
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  parar: 'M7 7h10v10H7z',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  galeria: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  inicio: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  guias: 'M5 4h11l3 3v13H5zM8 10h8M8 14h8',
  historico: 'M12 21a9 9 0 1 0-9-9M3 4v5h5M12 7v5l3 2',
  mais: 'M4 7h16M4 12h16M4 17h16',
  perigo: 'M12 3l10 18H2zM12 10v5M12 18h.01',
  voltar: 'M15 5l-7 7 7 7',
  enviar: 'M4 12h15M13 6l6 6-6 6',
  som: 'M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 0 1 0 6',
  lapis: 'M4 20l1-4L16 5l3 3L8 19z',
  ok: 'M5 12l5 5 9-11',
  cadeado: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
  lixo: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
  busca: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5',
};
export function Icone({ n, t = 22 }: { n: keyof typeof D | string; t?: number }) {
  return <svg width={t} height={t} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={D[n]} /></svg>;
}
