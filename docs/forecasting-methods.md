# Metode dan Rumus Forecasting

Dokumen ringkas ini menjelaskan cara kerja modul forecasting di Platform Data & Forecasting untuk dipaparkan kepada pihak instansi.

---

## 1. Syarat Data

- Minimal **4 periode** data berurutan (misalnya tahun `2020..2023` atau bulan `2024-01..2024-04`).
- Jika dalam satu periode terdapat banyak baris, data diagregasi terlebih dahulu sesuai pilihan pengguna (`sum`, `mean`, `median`, `min`, atau `max`).

---

## 2. Empat Model Baseline

Misalkan deret historis berisi $n$ nilai $y_0, y_1, \dots, y_{n-1}$ dan kita ingin memprediksi $h$ langkah ke depan ($k = 1, 2, \dots, h$):

| Model | Rumus Prediksi $\hat{y}_{n-1+k}$ | Cocok Untuk |
|---|---|---|
| **Naive** | $\hat{y}_{n-1+k} = y_{n-1}$ | Data yang relatif stabil di level terakhir |
| **Moving Average** ($w = 3$) | $\hat{y}_{n-1+k} = \dfrac{1}{w} \sum_{i=n-w}^{n-1} y_i$ | Data berfluktuasi acak di sekitar rata-rata jangka pendek |
| **Drift** | $\hat{y}_{n-1+k} = y_{n-1} + k \cdot \dfrac{y_{n-1} - y_0}{n - 1}$ | Data dengan kecenderungan naik/turun dari awal ke akhir |
| **Linear Trend** (OLS) | $\hat{y}_{n-1+k} = a(n - 1 + k) + b$ (regresi linear terhadap indeks waktu) | Data dengan tren garis lurus yang konsisten |

---

## 3. Evaluasi dan Pemilihan Model Terbaik

Untuk mencegah kebocoran data masa depan, evaluasi menggunakan **holdout berurutan** (*temporal split*):

- Jumlah periode uji: $m = \max(1, \min(3, \text{round}(0{,}2 \cdot n)))$, dengan syarat data latih minimal 3 titik ($m \le n - 3$).
- Keempat model dilatih pada $n - m$ periode pertama, lalu diuji pada $m$ periode terakhir.
- Metrik kesalahan yang dihitung pada data uji ($e_t = y_t - \hat{y}_t$):
  - **MAE** (*Mean Absolute Error*): $\text{MAE} = \dfrac{1}{m}\sum |e_t|$ — rata-rata selisih absolut dalam satuan asli data.
  - **RMSE** (*Root Mean Squared Error*): $\text{RMSE} = \sqrt{\dfrac{1}{m}\sum e_t^2}$ — lebih sensitif terhadap kesalahan besar.
  - **MAPE** (*Mean Absolute Percentage Error*): $\text{MAPE} = \dfrac{100\%}{m}\sum \left|\dfrac{e_t}{y_t}\right|$ (untuk $y_t \neq 0$) — rata-rata persentase kesalahan.
- **Model terbaik** dipilih berdasarkan **MAE terkecil** (jika sama, dipilih **RMSE terkecil**), lalu dilatih ulang menggunakan **seluruh $n$ periode** untuk menghasilkan prediksi ke depan.

---

## 4. Rentang Perkiraan (Batas Bawah – Batas Atas)

Setiap nilai prediksi $\hat{y}$ dilengkapi rentang perkiraan kasar berbasis RMSE data uji:

$$\text{batas\_bawah} = \hat{y} - 1{,}96 \times \text{RMSE}, \qquad \text{batas\_atas} = \hat{y} + 1{,}96 \times \text{RMSE}$$

Jika seluruh data historis bernilai non-negatif ($y_t \ge 0$), maka `batas_bawah` dibatasi minimal `0`.

---

## 5. Batasan dan Catatan Penting

- Prediksi merupakan **indikasi berbasis pola historis**, bukan kepastian — perubahan kebijakan atau kejadian luar biasa tidak tercermin otomatis di data masa lalu.
- Jika jumlah periode historis kurang dari 10, hasil ditandai sebagai **indikatif**.
- Jika ada periode yang terlewat/bolong (mis. tahun meloncat), sistem menampilkan peringatan bahwa jarak antar-periode dianggap seragam.
- Jika data bersih mengalami edit manual atau *apply review* setelah forecast dijalankan, laporan forecast otomatis menandai hasil sebelumnya sebagai **usang** agar pengguna menjalankan ulang forecast.
