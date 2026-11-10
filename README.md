# MedVoice Frontend

Antarmuka web MedVoice (Vue 3 + Vite). UI dilayani di path `/ui/`, dan semua request `/v1` diteruskan ke engine API (backend) lewat proxy sehingga browser hanya melihat satu origin.

## Prasyarat

- Node.js 22 atau lebih baru (untuk mode development)
- Docker dan Docker Compose (untuk mode deploy)
- Engine API MedVoice (backend) sudah berjalan, default di `http://localhost:8000`

## 1. Konfigurasi `.env`

Salin file contoh, lalu sesuaikan nilainya:

```powershell
copy .env.example .env
```

| Variabel | Dipakai oleh | Keterangan |
|---|---|---|
| `API_UPSTREAM` | Docker (nginx) | Alamat engine API, mis. `http://host.docker.internal:8000` jika backend di host yang sama |
| `FRAME_ANCESTORS` | Docker (nginx) | Origin web RS yang boleh menyematkan widget, dipisah spasi. Kosong = hanya origin sendiri |
| `WEB_PORT` | Docker | Port UI di host (hanya 127.0.0.1), default `8080` |
| `DEV_PORT` | `npm run dev` | Port Vite dev server, default `5173` |
| `DEV_API_UPSTREAM` | `npm run dev` | Alamat engine API yang diproksi di `/v1`, default `http://localhost:8000` |

Tidak ada variabel yang masuk ke bundel JS. File `.env` tidak ikut di-commit.

## 2. Menjalankan mode development

```powershell
npm install
npm run dev
```

Buka `http://localhost:5173/ui/`. Request ke `/v1` otomatis diproksi ke `DEV_API_UPSTREAM`, jadi backend harus sudah aktif.

Perintah lain:

```powershell
npm run build     # build produksi ke folder dist/
npm run preview   # preview hasil build secara lokal
npm test          # jalankan unit test (src/live/*.test.js)
```

## 3. Menjalankan dengan Docker (deploy)

Dari folder ini:

```powershell
docker compose up -d --build
```

Container nginx akan:

- melayani UI di `http://localhost:8080/ui/` (sesuai `WEB_PORT`)
- mem-proxy `/v1` (HTTP dan WebSocket) ke `API_UPSTREAM`
- mengarahkan `/` ke `/ui/`

Port hanya dibuka di `127.0.0.1`. Untuk akses dari luar, letakkan di belakang reverse proxy dengan TLS.

Perintah berguna:

```powershell
docker compose logs -f web      # lihat log
docker compose down             # hentikan
docker compose up -d --build    # rebuild setelah ada perubahan kode
```

Jika backend berada di server lain, isi `API_UPSTREAM` dengan alamatnya, mis. `http://10.0.0.5:8000`.

## Struktur folder

```
src/
  assets/      aset statis (ikon, gambar)
  components/  komponen Vue yang dipakai ulang
  live/        logika transkrip langsung (WebSocket, audio) beserta unit test
  styles/      stylesheet global
  views/       halaman aplikasi (termasuk views/admin)
legacy/        widget lama (vanilla JS) dan demo penyematan
public/        file statis yang disalin apa adanya ke dist/
nginx.conf.template  konfigurasi nginx untuk container
```

## Troubleshooting

- **UI tampil tapi API gagal**: pastikan backend berjalan dan `DEV_API_UPSTREAM` atau `API_UPSTREAM` menunjuk ke alamat yang benar.
- **Port bentrok**: ubah `DEV_PORT` atau `WEB_PORT` di `.env`, lalu jalankan ulang.
- **Docker di Linux tidak bisa mencapai backend di host**: `docker-compose.yml` sudah memetakan `host.docker.internal` ke host-gateway. Pastikan backend mendengarkan di `0.0.0.0`, bukan hanya `127.0.0.1`.
- **Widget tidak bisa di-embed di web RS**: tambahkan origin web RS ke `FRAME_ANCESTORS`, lalu rebuild container.
