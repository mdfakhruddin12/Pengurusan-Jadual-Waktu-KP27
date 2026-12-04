# Jadual KP2027 Pendidikan Khas

Sistem pengurusan jadual waktu KP2027 Pendidikan Khas Sekolah Menengah
(Kefungsian Rendah & Kefungsian Sederhana Tingkatan 1–5), dengan relief guru,
permohonan cuti dan akaun sekolah. Sistem ini berasingan daripada TadbirHub.

## Fail

| Fail | Kegunaan |
|------|----------|
| `index.html` + `landing.js` | Halaman log masuk / daftar, daftar sekolah, sertai sekolah |
| `panduan.html` | Panduan pengguna untuk guru (BM / EN, mod cerah / gelap) |
| `slot-times.js` | Ubah masa setiap waktu (Masa Waktu) |
| `landing.css`, `landing-ui.js` | Halaman utama: BM / EN, mod cerah / gelap, karusel skrin, tab langkah automatik, soalan lazim |
| `reviews.js` | Ulasan pengguna: senarai awam di halaman utama; ahli aktif menulis ulasan dari pil status aplikasi (`reviews/{uid}`, sembunyi dengan `hidden: true` dalam Console) |
| `jadual-kp2027-pk.html` | Aplikasi jadual |
| `relief.js` | Tab Relief Guru (kehadiran & guru ganti) |
| `akaun.js` | Tab Cuti (borang cuti) & Pasukan (urus ahli, lantikan tugas) |
| `cloud-sync.js` | Data sekolah dalam Firestore, peranan, mod paparan sahaja |
| `firebase-init.js` | Pemuat Firebase bersama |
| `firebase-config.js` | Konfigurasi projek Firebase |
| `firestore.rules` | Peraturan keselamatan (peranan & akses setiap sekolah) |

## Peranan

| Peranan | Boleh |
|---------|-------|
| **Pentadbir (GPK Pendidikan Khas)** | Daftar sekolah, luluskan guru yang menyertai, tanda Guru PPKI, lantik Pembuat Jadual & Guru Relief, pautkan akaun dengan nama dalam jadual, semua akses |
| **Pembuat Jadual** (beberapa guru boleh dilantik) | Ubah jadual |
| **Guru Relief** (beberapa guru boleh dilantik) | Rekod ketidakhadiran, agih guru ganti dalam **Relief Guru** |
| **Guru** | Lihat jadual (paparan sahaja); Guru PPKI boleh mengisi borang cuti |

Jemputan e-mel: GPK masukkan e-mel guru di tab **Pasukan → Jemput melalui E-mel**. Apabila guru itu
mendaftar / log masuk dengan e-mel tersebut, akaunnya terus aktif dalam sekolah (tanpa kod dan kelulusan).

Aliran: guru daftar akaun → masukkan **kod sekolah** daripada GPK → GPK luluskan di tab
**Pasukan**, pautkan nama guru dalam jadual dan lantik tugas (**Lantikan Tugas**) → guru isi
borang di tab **Cuti** → cuti terus muncul dalam **Relief Guru** (tiada kelulusan) → Guru Relief agih guru ganti.

## Mod data

- **Tanpa Firebase** (`window.FIREBASE_CONFIG = null`): tiada akaun; data disimpan dalam
  pelayar sahaja. Gunakan *Eksport → Sandaran (JSON)* untuk memindahkan data.
- **Dengan Firebase**: setiap sekolah mempunyai data sendiri (`schools/{id}/data/main` untuk jadual,
  `schools/{id}/data/relief` untuk relief) yang dikongsi secara langsung antara ahli sekolah tersebut.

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

## Jenama

Hijau zamrud (utama, `#047857`) + emas (aksen). Dalam `tailwind.config` (index.html, jadual-kp2027-pk.html) skala `blue` dipetakan ke zamrud dan `indigo` ke emas, jadi kelas sedia ada (`bg-blue-600`, `text-indigo-700`…) ikut jenama. `landing.css` dan `panduan.html` guna nilai yang sama.
