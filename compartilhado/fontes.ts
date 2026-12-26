const OFICIAIS = ['microsoft.com', 'intel.com', 'amd.com', 'nvidia.com', 'ubuntu.com', 'canonical.com', 'debian.org', 'fedoraproject.org', 'linuxmint.com', 'kernel.org', 'dell.com', 'hp.com', 'lenovo.com', 'acer.com', 'asus.com', 'msi.com', 'gigabyte.com', 'asrock.com', 'samsung.com', 'lg.com', 'kingston.com', 'crucial.com', 'corsair.com', 'seagate.com', 'westerndigital.com', 'sandisk.com', 'tp-link.com', 'realtek.com', 'apple.com', 'google.com', 'logitech.com', 'aoc.com', 'philips.com', 'positivo.com.br', 'intelbras.com', 'intelbras.com.br'];
const FORUM = /(^|\.)(answers|community|communities|forum|forums|discourse|techcommunity|discussions|h30434)\.|\/answers\/|\/forum/;

/** Oficial = domínio de fabricante ou do sistema, exceto fórum. O resto é pista a validar. */
export function classificarFonte(url: string): { responsavel: string; tipo: 'oficial' | 'pista' } {
  let u: URL;
  try { u = new URL(url); } catch { return { responsavel: 'desconhecido', tipo: 'pista' }; }
  const h = u.hostname.replace(/^www\./, '');
  const oficial = OFICIAIS.some((d) => h === d || h.endsWith(`.${d}`)) && !FORUM.test(h + u.pathname);
  return { responsavel: h, tipo: oficial ? 'oficial' : 'pista' };
}
