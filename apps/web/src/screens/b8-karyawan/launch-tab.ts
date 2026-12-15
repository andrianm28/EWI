// Buka URL peluncuran (LTI) di tab baru. URL baru didapat setelah panggilan API, padahal pemblokir pop-up hanya
// mengizinkan tab baru langsung saat klik. Jadi tab kosong dibuka sinkron saat klik, akses baliknya ke ELGOS
// diputus (setara noopener), lalu diarahkan begitu URL datang. Bila gagal, tab kosong ditutup lagi.
// Bila browser menolak tab baru, peluncuran jatuh ke tab yang sama supaya karyawan tetap bisa belajar.
export async function openLaunchTab(getUrl: () => Promise<string>): Promise<void> {
  const tab = window.open('', '_blank')
  if (tab) tab.opener = null
  try {
    const url = await getUrl()
    // Tab kosong ditutup karyawan sebelum URL datang: tetap luncurkan, di tab ini
    if (tab && !tab.closed) tab.location.href = url
    else window.location.assign(url)
  } catch (e) {
    tab?.close()
    throw e
  }
}
