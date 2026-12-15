// Buka URL peluncuran (LTI) di tab baru. URL baru didapat setelah panggilan API, padahal pemblokir pop-up hanya
// mengizinkan tab baru langsung saat klik. Jadi tab kosong dibuka sinkron saat klik, akses baliknya ke ELGOS
// diputus (setara noopener), lalu diarahkan begitu URL datang. Bila gagal, tab kosong ditutup lagi.
// Bila browser menolak tab baru, peluncuran jatuh ke tab yang sama supaya karyawan tetap bisa belajar.
// Jangan ganti dengan window.open(url, '_blank', 'noopener'): fitur noopener tidak menyalin sessionStorage (token),
// sehingga karyawan keluar sesi saat tool kembali ke ELGOS ("Kembali ke ELGOS"), dan URL baru ada setelah await.
export async function openLaunchTab(getUrl: () => Promise<string>): Promise<void> {
  const tab = window.open('', '_blank')
  if (tab) tab.opener = null
  try {
    const url = await getUrl()
    if (!tab) window.location.assign(url)
    // Tab kosong ditutup karyawan sebelum URL datang = batal; tab ini tetap di Rencana belajar
    else if (!tab.closed) tab.location.href = url
  } catch (e) {
    tab?.close()
    throw e
  }
}
