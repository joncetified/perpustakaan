# Rak Bacaan
Aplikasi lokal Angular, Fastify dan PostgreSQL untuk koleksi, penerimaan eksemplar, peminjaman tujuh hari, serta pengembalian yang dikonfirmasi petugas. Kalender transaksi menggunakan Asia/Jakarta.
## Menjalankan
Jalankan `node init-env.cjs` sekali, kemudian `docker compose up -d --build`. Buka http://localhost:4500. Admin awal: username **admin**, password pada ADMIN_PASSWORD di .env lokal. Nilai ini hanya digunakan ketika belum ada admin. Jangan unggah .env.
Admin menambah judul, petugas, dan penerimaan. Judul baru belum bisa dipinjam sampai eksemplarnya diterima. Anggota membuat akun sendiri dan hanya melihat pinjamannya. Petugas mencatat penerimaan dan pengembalian fisik. Laporan peminjaman dan buku masuk dapat dicetak atau disimpan sebagai PDF via browser.
Stok tersedia menghitung eksemplar baik yang tidak dipinjam; pinjaman aktif lama tanpa kode tetap diperhitungkan. Data tersimpan di volume proyek. Jangan gunakan down -v pada database utama.
## Pengujian
Gunakan project Compose terpisah dengan WEB_PORT=4501 dan database kosong. Setelah layanan siap, jalankan node --env-file=.env --test test.js dari folder proyek. Tes hanya mengakses port 4501. Tidak menggunakan basis data proyek referensi.

## Sirkulasi di meja layanan
Klik **Ajukan pinjaman** mengirim permintaan, bukan mengunci eksemplar. Anggota dapat membatalkan permintaan sendiri melalui Pinjaman. Saat anggota datang, petugas mencocokkan nama dan username, menyerahkan buku, lalu menekan **Konfirmasi buku diserahkan**. Pada saat itulah stok berkurang dan batas tujuh hari mulai dihitung. Petugas mengonfirmasi pengembalian setelah menerima buku fisik. Klik tab Pinjaman untuk memuat status terkini.
Alur meja layanan merujuk pada [panduan sirkulasi Koha](https://koha-community.org/manual/25.11/en/html/circulation.html); Setiap eksemplar kini memiliki kode inventaris dan label barcode Code 128.
## Inventaris dan perpanjangan
Penerimaan 1–500 buku menghasilkan satu nomor RB per eksemplar. Di menu Inventaris, cari judul atau pindai kode; cetak label sesuai hasil pencarian. Petugas mencatat kondisi Baik, Rusak, atau Hilang setelah pemeriksaan fisik. Nama pemeriksa dan waktu terakhir disimpan. Ini pencatatan per eksemplar, belum berita acara stok opname per periode.
Saat menyerahkan buku, cocokkan kode label dengan pilihan eksemplar fisik. Pinjaman aktif tidak dapat dipinjamkan lagi atau diubah kondisinya sebelum dikembalikan. Petugas dapat memperpanjang satu kali, tujuh hari dari tenggat awal, bila belum terlambat dan tidak ada permintaan anggota lain untuk judul tersebut. Tidak ada denda otomatis.
Migrasi membuat nomor untuk penerimaan lama dan tidak mengarang kode untuk riwayat pinjaman sebelum penerapan barcode. Cocokkan label dengan buku fisik sebelum mengoperasikan sirkulasi baru.

## Peran layanan
Super Admin (superadmin; kata sandi awal SUPER_PASSWORD di .env) melihat direktori akun dan membuat Admin, Kepala Perpustakaan, serta Petugas. Kepala Perpustakaan membaca dan mencetak indikator agregat tanpa identitas peminjam. Admin mengelola judul, penerimaan, inventaris, dan akun Petugas. Petugas sirkulasi menyerahkan buku, memperpanjang pinjaman, menerima pengembalian dan mencetak laporan pinjaman. Anggota mencari, mengajukan dan melihat transaksi sendiri. Pendaftaran publik selalu menghasilkan Anggota. Untuk instalasi lama, jalankan node init-env.cjs sebelum membangun ulang; kredensial yang sudah ada tetap dipertahankan.
