# Jadual KP2027 Pendidikan Khas

Sistem pengurusan jadual waktu KP2027 Pendidikan Khas Sekolah Menengah
(Kefungsian Rendah & Kefungsian Sederhana Tingkatan 1–3).

## Fail

| Fail | Kegunaan |
|------|----------|
| `jadual-kp2027-pk.html` | Aplikasi utama |
| `index.html` | Halaman utama GitHub Pages (terus ke aplikasi) |
| `cloud-sync.js` | Log masuk Google & segerak data secara langsung (Firebase) |
| `firebase-config.js` | Konfigurasi projek Firebase anda |
| `firestore.rules` | Senarai e-mel yang dibenarkan mengakses data |

## Mod data

- **Tanpa Firebase** (`window.FIREBASE_CONFIG = null`): data disimpan dalam pelayar
  setiap pengguna sahaja. Gunakan *Eksport → Sandaran (JSON)* untuk memindahkan data.
- **Dengan Firebase**: pengguna log masuk dengan Google. Semua pengguna yang
  dibenarkan berkongsi data yang sama dan nampak perubahan serta-merta.
  Salinan juga disimpan dalam pelayar sebagai cadangan luar talian.

## Persediaan Firebase (sekali sahaja)

1. Buka <https://console.firebase.google.com> → **Add project**.
2. **Build → Authentication → Get started → Sign-in method → Google → Enable**.
3. **Authentication → Settings → Authorized domains → Add domain**:
   `NAMA-PENGGUNA.github.io`
4. **Build → Firestore Database → Create database** (pilih lokasi `asia-southeast1`).
5. **Firestore → Rules**: tampal kandungan `firestore.rules`, tukar senarai e-mel,
   klik **Publish**.
6. **Project settings → Your apps → Web (`</>`)** → daftar aplikasi → salin
   `firebaseConfig` ke dalam `firebase-config.js`.

## Terbitkan di GitHub Pages

Repositori → **Settings → Pages → Source: Deploy from a branch → `main` / root → Save**.
Laman akan tersedia di `https://NAMA-PENGGUNA.github.io/NAMA-REPO/`.
