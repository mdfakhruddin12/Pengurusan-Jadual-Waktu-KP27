/* =========================================================================
 * KONFIGURASI FIREBASE (segerak data secara langsung)
 * -------------------------------------------------------------------------
 * Biarkan null  -> aplikasi simpan data dalam pelayar sahaja (luar talian).
 * Isi objek     -> semua pengguna yang dibenarkan berkongsi data yang sama.
 *
 * Cara dapatkan: Firebase Console -> Project settings -> Your apps -> Web app
 * -> salin objek "firebaseConfig" dan tampal di bawah.
 * Nilai ini selamat untuk didedahkan secara awam; keselamatan data dikawal
 * oleh firestore.rules (hanya e-mel yang disenaraikan boleh baca / tulis).
 * ========================================================================= */
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyCS-sHxkD7de09-YFRbdWzixgs0gDdVKrY",
  authDomain: "pengurusan-jadual-kp27.firebaseapp.com",
  projectId: "pengurusan-jadual-kp27",
  storageBucket: "pengurusan-jadual-kp27.firebasestorage.app",
  messagingSenderId: "491345136956",
  appId: "1:491345136956:web:cc063e022d7b346c4c2239"
};

/* Contoh:
window.FIREBASE_CONFIG = {
  apiKey: "AIza...",
  authDomain: "nama-projek.firebaseapp.com",
  projectId: "nama-projek",
  storageBucket: "nama-projek.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abc123"
};
*/

// Lokasi dokumen data dalam Firestore (biasanya tidak perlu diubah)
window.CLOUD_DOC_PATH = 'jadual/kp2027';
