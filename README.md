# Jadual KP2027 Pendidikan Khas

Sistem pengurusan jadual waktu KP2027 Pendidikan Khas Sekolah Menengah
(Kefungsian Rendah & Kefungsian Sederhana Tingkatan 1–5), dengan relief guru,
permohonan cuti dan akaun sekolah. Sistem ini berasingan daripada TadbirHub.

## Fail

| Fail | Kegunaan |
|------|----------|
| `index.html` + `landing.js` | Halaman log masuk / daftar, daftar sekolah, sertai sekolah |
| `jadual-kp2027-pk.html` | Aplikasi jadual |
| `relief.js` | Tab Relief Guru (kehadiran & guru ganti) |
| `akaun.js` | Tab Cuti (mohon / lulus cuti) & Pasukan (urus ahli) |
| `cloud-sync.js` | Data sekolah dalam Firestore, peranan, mod paparan sahaja |
| `firebase-init.js` | Pemuat Firebase bersama |
| `firebase-config.js` | Konfigurasi projek Firebase |
| `firestore.rules` | Peraturan keselamatan (peranan & akses setiap sekolah) |

## Peranan

| Peranan | Boleh |
|---------|-------|
| **Pentadbir (GPK Pendidikan Khas)** | Daftar sekolah, luluskan guru yang menyertai, tanda Guru PPKI, lantik Pembuat Jadual, pautkan akaun dengan nama dalam jadual, luluskan / tolak cuti, ubah jadual |
| **Pembuat Jadual** (guru dilantik) | Ubah jadual, urus relief bagi cuti yang telah diluluskan, rekod ketidakhadiran guru (menunggu kelulusan GPK) |
| **Guru** | Lihat jadual (paparan sahaja); Guru PPKI boleh memohon cuti |

Aliran: guru daftar akaun → masukkan **kod sekolah** daripada GPK → GPK luluskan di tab
**Pasukan** dan pautkan nama guru dalam jadual → guru mohon cuti di tab **Cuti** →
GPK luluskan → cuti muncul dalam **Relief Guru** untuk Pembuat Jadual.

## Mod data

- **Tanpa Firebase** (`window.FIREBASE_CONFIG = null`): tiada akaun; data disimpan dalam
  pelayar sahaja. Gunakan *Eksport → Sandaran (JSON)* untuk memindahkan data.
- **Dengan Firebase**: setiap sekolah mempunyai data sendiri (`schools/{id}/data/main`)
  yang dikongsi secara langsung antara ahli sekolah tersebut.

## Persediaan Firebase

1. **Authentication → Sign-in method**: aktifkan **Email/Password** dan **Google**.
2. **Authentication → Settings → Authorized domains**: pastikan `NAMA-PENGGUNA.github.io` ada.
3. **Firestore → Rules**: tampal kandungan `firestore.rules`, klik **Publish**.
   (Kemas kini ini setiap kali `firestore.rules` berubah.)
4. **Project settings → Your apps → Web (`</>`)** → salin `firebaseConfig` ke `firebase-config.js`.

Pilihan: **Authentication → Templates** untuk menukar bahasa / teks e-mel pengesahan
dan set semula kata laluan.

## Terbitkan di GitHub Pages

Repositori → **Settings → Pages → Source: Deploy from a branch → `main` / root → Save**.
Laman akan tersedia di `https://NAMA-PENGGUNA.github.io/NAMA-REPO/`.
