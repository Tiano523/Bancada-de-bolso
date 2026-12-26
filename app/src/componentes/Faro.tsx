/** Faro, o urso do FaroPC. A lanterna de cabeça acende enquanto ele examina o caso. */
export function Faro({ t = 40, examinando = false }: { t?: number; examinando?: boolean }) {
  return (
    <svg className={examinando ? 'faro examinando' : 'faro'} width={t} height={t} viewBox="0 0 96 96" aria-hidden="true">
      <g fill="#6d4630"><circle cx="21" cy="25" r="14" /><circle cx="75" cy="25" r="14" /><path d="M48 14c25 0 39 16 39 38S71 90 48 90 9 74 9 52s14-38 39-38z" /></g>
      <g fill="#b98a68"><circle cx="21" cy="25" r="7" /><circle cx="75" cy="25" r="7" /></g>
      <path fill="#33231a" d="M12 37c10-7 23-10 36-10s26 3 36 10l2 9c-11-7-24-10-38-10s-27 3-38 10z" />
      <circle cx="48" cy="30" r="12" fill="#33231a" /><circle className="lanterna" cx="48" cy="30" r="8" fill="#f6b04a" />
      <ellipse cx="48" cy="69" rx="21" ry="16" fill="#ecd3b4" />
      <g fill="#22160f"><circle cx="31" cy="53" r="4" /><circle cx="65" cy="53" r="4" /><path d="M40 61c0-3 4-4 8-4s8 1 8 4-5 7-8 7-8-4-8-7z" /></g>
      <path fill="none" stroke="#22160f" strokeWidth="2.6" strokeLinecap="round" d="M48 68v4m-8 3c2 3 6 3 8 0 2 3 6 3 8 0" />
    </svg>
  );
}
