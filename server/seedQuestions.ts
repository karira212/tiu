import type { OptionKey } from '../src/types.ts';

export interface SeedQuestion {
  questionNumber: number;
  prompt: string;
  statement1: string;
  statement2: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  optionE: string;
  correctAnswer: OptionKey;
  explanation: string;
}

const OPT_A = 'Pernyataan (1) saja cukup, tetapi pernyataan (2) saja tidak cukup.';
const OPT_B = 'Pernyataan (2) saja cukup, tetapi pernyataan (1) saja tidak cukup.';
const OPT_C = 'Kedua pernyataan bersama-sama cukup, tetapi masing-masing pernyataan saja tidak cukup.';
const OPT_D = 'Masing-masing pernyataan (1) maupun (2) saja sudah cukup.';
const OPT_E = 'Kedua pernyataan, baik sendiri-sendiri maupun bersama-sama, tidak cukup.';

const rawQuestions: Array<{
  n: number;
  q: string;
  s1: string;
  s2: string;
  k: OptionKey;
  exp: string;
}> = [
  {
    n: 1,
    q: 'Berapakah nilai x?',
    s1: 'x : y = 3 : 4',
    s2: 'x + y = 28',
    k: 'C',
    exp: 'Dari rasio, x = 3k dan y = 4k. Pernyataan (1) sendiri belum menentukan k, sedangkan pernyataan (2) sendiri belum menentukan x. Jika digabungkan, 3k + 4k = 28, sehingga 7k = 28 dan k = 4. Jadi x = 12. Kedua pernyataan bersama-sama cukup.'
  },
  {
    n: 2,
    q: 'Apakah bilangan bulat n merupakan bilangan ganjil?',
    s1: 'n² merupakan bilangan ganjil.',
    s2: 'n³ + 1 merupakan bilangan genap.',
    k: 'D',
    exp: 'Jika n² ganjil, n pasti ganjil. Jika n³ + 1 genap, maka n³ ganjil; karena pangkat ganjil mempertahankan paritas, n juga ganjil. Masing-masing pernyataan cukup.'
  },
  {
    n: 3,
    q: 'Diketahui n > 1 merupakan bilangan bulat. Apakah n merupakan bilangan prima?',
    s1: 'n mempunyai tepat dua faktor positif.',
    s2: 'Banyaknya bilangan asli kurang dari n yang relatif prima terhadap n adalah n − 1.',
    k: 'D',
    exp: 'Pernyataan (1) adalah definisi bilangan prima untuk n > 1, sehingga cukup. Pernyataan (2) juga cukup: jika semua bilangan 1 sampai n − 1 relatif prima terhadap n, maka n tidak mempunyai faktor lain selain 1 dan n, sehingga n prima. Jadi masing-masing pernyataan cukup.'
  },
  {
    n: 4,
    q: 'Berapakah jumlah pegawai dalam sebuah unit?',
    s1: 'Seperempat pegawai tidak hadir dan jumlah pegawai yang tidak hadir adalah 8 orang.',
    s2: 'Jumlah pegawai yang hadir adalah 24 orang.',
    k: 'A',
    exp: 'Dari (1), 1/4 N = 8 sehingga N = 32. Pernyataan (1) cukup. Pernyataan (2) hanya memberikan jumlah pegawai yang hadir dan tidak menentukan total pegawai.'
  },
  {
    n: 5,
    q: 'Berapakah persentase kenaikan harga suatu produk?',
    s1: 'Harga produk sebelum kenaikan adalah Rp200.000.',
    s2: 'Harga produk setelah kenaikan adalah Rp250.000.',
    k: 'C',
    exp: 'Kedua harga diperlukan. Kenaikan = Rp250.000 − Rp200.000 = Rp50.000. Persentase kenaikan = (50.000 / 200.000) × 100% = 25%. Jadi kedua pernyataan bersama-sama cukup.'
  },
  {
    n: 6,
    q: 'Apakah bilangan bulat positif n habis dibagi 8?',
    s1: 'n² habis dibagi 64.',
    s2: 'n³ habis dibagi 512.',
    k: 'D',
    exp: 'Karena 64 = 2⁶, jika n² habis dibagi 2⁶ maka n mengandung setidaknya faktor 2³ = 8. Karena 512 = 2⁹, jika n³ habis dibagi 2⁹ maka n juga mengandung setidaknya faktor 2³. Masing-masing pernyataan cukup.'
  },
  {
    n: 7,
    q: 'Berapakah nilai rata-rata dari lima bilangan?',
    s1: 'Jumlah kelima bilangan tersebut adalah 375.',
    s2: 'Median dari kelima bilangan tersebut adalah 75.',
    k: 'A',
    exp: 'Dari (1), rata-rata = 375 / 5 = 75 sehingga cukup. Median 75 tidak menentukan rata-rata secara pasti karena susunan nilai lain dapat berbeda.'
  },
  {
    n: 8,
    q: 'Apakah bilangan bulat positif n habis dibagi 5?',
    s1: 'n² habis dibagi 25.',
    s2: 'Digit terakhir n adalah 0 atau 5.',
    k: 'D',
    exp: 'Jika n² habis dibagi 25 = 5², maka n pasti memiliki faktor 5. Digit terakhir 0 atau 5 juga langsung menjamin keterbagian oleh 5. Masing-masing pernyataan cukup.'
  },
  {
    n: 9,
    q: 'Berapakah nilai y?',
    s1: 'y² = 81',
    s2: 'y + 5 < 0',
    k: 'C',
    exp: 'Dari (1), y = 9 atau y = −9 sehingga belum tunggal. Dari (2), y < −5 dan masih banyak kemungkinan. Jika digabungkan, hanya y = −9 yang memenuhi.'
  },
  {
    n: 10,
    q: 'Berapakah nilai real x?',
    s1: 'x² − 6x + 8 = 0',
    s2: 'Jarak x terhadap 5 lebih kecil daripada jarak x terhadap 1.',
    k: 'C',
    exp: 'Dari (1), (x − 2)(x − 4) = 0 sehingga x = 2 atau 4. Pernyataan (2) berarti |x − 5| < |x − 1|. Titik tengah 1 dan 5 adalah 3, sehingga x > 3. Gabungkan dengan kandidat x = 2 atau 4, maka x = 4.'
  },
  {
    n: 11,
    q: 'Berapa hari A dan B menyelesaikan pekerjaan apabila bekerja bersama-sama?',
    s1: 'A sendiri dapat menyelesaikan pekerjaan dalam 12 hari.',
    s2: 'B sendiri dapat menyelesaikan pekerjaan dalam 18 hari.',
    k: 'C',
    exp: 'Laju A = 1/12 pekerjaan per hari dan laju B = 1/18. Bersama-sama: 1/12 + 1/18 = 5/36. Waktu = 36/5 = 7,2 hari. Kedua pernyataan diperlukan.'
  },
  {
    n: 12,
    q: 'Berapakah jumlah seluruh peserta dalam suatu kegiatan?',
    s1: 'Sebanyak 60% peserta adalah perempuan dan jumlah perempuan 30 orang.',
    s2: 'Jumlah peserta laki-laki 20 orang.',
    k: 'A',
    exp: 'Dari (1), 60% × N = 30 sehingga N = 50. Pernyataan (1) cukup. Pernyataan (2) saja belum menentukan total peserta.'
  },
  {
    n: 13,
    q: 'Berapakah nilai bilangan bulat x?',
    s1: '|2x − 5| = 7',
    s2: 'x² < 10',
    k: 'C',
    exp: 'Dari (1), 2x − 5 = 7 menghasilkan x = 6, atau 2x − 5 = −7 menghasilkan x = −1. Dari (2), karena x bulat, x dapat bernilai −3 sampai 3. Jika digabungkan, hanya x = −1 yang memenuhi.'
  },
  {
    n: 14,
    q: 'Berapakah luas segitiga yang panjang alasnya 12 cm?',
    s1: 'Tinggi segitiga tersebut adalah 8 cm.',
    s2: 'Keliling segitiga tersebut adalah 30 cm.',
    k: 'A',
    exp: 'Alas sudah diketahui 12 cm. Dari (1), luas = 1/2 × 12 × 8 = 48 cm² sehingga cukup. Keliling saja tidak menentukan tinggi dan luas secara tunggal.'
  },
  {
    n: 15,
    q: 'Sebuah barisan geometri mempunyai rasio r. Berapakah nilai r?',
    s1: 'a₁ = 4 dan a₂ = 12.',
    s2: 'a₃ = 36 dan a₄ = 108.',
    k: 'D',
    exp: 'Dari (1), r = 12/4 = 3. Dari (2), r = 108/36 = 3. Masing-masing pernyataan cukup.'
  },
  {
    n: 16,
    q: 'Diketahui x dan y bilangan real serta x ≠ y. Berapakah nilai x?',
    s1: 'x + y = 10',
    s2: 'x² + y² = 58',
    k: 'E',
    exp: 'Gabungkan: (x + y)² = x² + y² + 2xy, sehingga 100 = 58 + 2xy dan xy = 21. Maka x dan y adalah akar t² − 10t + 21 = 0, yaitu 3 dan 7. Pasangan dapat (3, 7) atau (7, 3), sehingga nilai x belum tunggal.'
  },
  {
    n: 17,
    q: 'Berapakah nilai x?',
    s1: '2ˣ = 32',
    s2: 'x merupakan bilangan prima kurang dari 10.',
    k: 'A',
    exp: 'Karena 32 = 2⁵, maka dari (1) x = 5. Pernyataan (2) memungkinkan x = 2, 3, 5, atau 7. Jadi hanya (1) yang cukup.'
  },
  {
    n: 18,
    q: 'Berapakah nilai k?',
    s1: '|k − 2| = 5',
    s2: 'k > 0',
    k: 'C',
    exp: 'Dari (1), k = 7 atau k = −3. Pernyataan (2) saja belum cukup. Jika digabungkan dengan k > 0, hanya k = 7 yang memenuhi.'
  },
  {
    n: 19,
    q: 'Berapakah panjang sisi sebuah persegi?',
    s1: 'Luas persegi adalah 196 cm².',
    s2: 'Panjang diagonal persegi adalah 14√2 cm.',
    k: 'D',
    exp: 'Dari (1), s² = 196 dan karena sisi positif, s = 14. Dari (2), d = s√2 sehingga 14√2 = s√2 dan s = 14. Masing-masing cukup.'
  },
  {
    n: 20,
    q: 'Berapakah nilai bilangan bulat x?',
    s1: 'x² − 10x + 21 = 0',
    s2: 'x dan x + 2 keduanya merupakan bilangan prima.',
    k: 'C',
    exp: 'Dari (1), (x − 3)(x − 7) = 0 sehingga x = 3 atau 7. Pernyataan (2) sendiri memungkinkan banyak pasangan prima kembar. Jika x = 3, x + 2 = 5 prima; jika x = 7, x + 2 = 9 bukan prima. Jadi x = 3.'
  },
  {
    n: 21,
    q: 'Apakah rasio jumlah siswa putra dan putri adalah 3 : 2?',
    s1: 'Jumlah siswa putra 24 orang dan jumlah seluruh siswa 40 orang.',
    s2: 'Jumlah siswa putri 16 orang.',
    k: 'A',
    exp: 'Dari (1), jumlah putri = 40 − 24 = 16 dan rasio 24 : 16 = 3 : 2. Pernyataan (1) cukup. Pernyataan (2) hanya memberi jumlah putri.'
  },
  {
    n: 22,
    q: 'Berapakah nilai x?',
    s1: '²log x = 5',
    s2: 'x merupakan pangkat bulat positif dari 2 dan 16 < x < 64.',
    k: 'D',
    exp: 'Dari (1), x = 2⁵ = 32. Dari (2), satu-satunya pangkat dua di antara 16 dan 64 adalah 32. Masing-masing cukup.'
  },
  {
    n: 23,
    q: 'Diketahui n bilangan bulat positif kurang dari 100. Berapakah nilai n?',
    s1: 'Jika n dibagi 7, sisanya 2.',
    s2: 'Jika n dibagi 9, sisanya 5.',
    k: 'E',
    exp: 'Bilangan yang bersisa 2 jika dibagi 7 sekaligus bersisa 5 jika dibagi 9 berbentuk n = 63k + 23. Untuk n < 100, nilai yang mungkin adalah 23 dan 86. Karena masih ada dua kemungkinan, bahkan kedua pernyataan bersama-sama belum cukup.'
  },
  {
    n: 24,
    q: 'Berapakah nilai x?',
    s1: '3x − 7 = 11',
    s2: 'x merupakan bilangan genap positif kurang dari 10.',
    k: 'A',
    exp: 'Dari (1), 3x = 18 sehingga x = 6. Pernyataan (2) memungkinkan 2, 4, 6, atau 8. Jadi hanya pernyataan (1) yang cukup.'
  },
  {
    n: 25,
    q: 'Berapakah luas sebuah lingkaran?',
    s1: 'Keliling lingkaran adalah 14π cm.',
    s2: 'Diameter lingkaran adalah 14 cm.',
    k: 'D',
    exp: 'Dari (1), 2πr = 14π sehingga r = 7 dan luas dapat ditentukan. Dari (2), diameter 14 juga memberi r = 7. Masing-masing cukup.'
  },
  {
    n: 26,
    q: 'Berapakah nilai bilangan bulat positif n?',
    s1: 'n mempunyai tepat 6 faktor positif.',
    s2: 'n merupakan bilangan genap dan n < 20.',
    k: 'E',
    exp: 'Gabungkan kedua syarat. n = 12 memiliki (2 + 1)(1 + 1) = 6 faktor, dan n = 18 juga memiliki (1 + 1)(2 + 1) = 6 faktor. Karena setidaknya dua nilai memenuhi, informasi belum cukup.'
  },
  {
    n: 27,
    q: 'Apakah x > 0?',
    s1: 'x³ > 0',
    s2: 'x² > 0',
    k: 'A',
    exp: 'Jika x³ > 0 maka x > 0, sehingga (1) cukup. Namun x² > 0 hanya memastikan x ≠ 0; x bisa positif atau negatif.'
  },
  {
    n: 28,
    q: 'Berapakah nilai bilangan bulat positif n?',
    s1: 'FPB dari n dan 18 adalah 6.',
    s2: 'KPK dari n dan 18 adalah 36.',
    k: 'C',
    exp: 'Gunakan FPB × KPK = hasil kali bilangan: 6 × 36 = n × 18, sehingga n = 12. Masing-masing pernyataan sendiri memungkinkan lebih dari satu nilai, sehingga keduanya diperlukan.'
  },
  {
    n: 29,
    q: 'Berapakah jarak yang ditempuh sebuah kendaraan?',
    s1: 'Kecepatan rata-rata kendaraan adalah 72 km/jam.',
    s2: 'Kendaraan melakukan perjalanan selama 2,5 jam.',
    k: 'C',
    exp: 'Gunakan s = v × t. Kecepatan saja atau waktu saja belum cukup. Jika digabungkan, s = 72 × 2,5 = 180 km.'
  },
  {
    n: 30,
    q: 'Berapakah nilai real x?',
    s1: 'x + 1/x = 5/2',
    s2: 'x > 1',
    k: 'C',
    exp: 'Dari (1), kalikan dengan 2x: 2x² − 5x + 2 = 0, yaitu (2x − 1)(x − 2) = 0, sehingga x = 1/2 atau 2. Dengan x > 1, diperoleh x = 2.'
  },
  {
    n: 31,
    q: 'Apakah bilangan bulat positif m habis dibagi 12?',
    s1: 'm habis dibagi 3 dan 4.',
    s2: 'm habis dibagi 6 dan merupakan bilangan genap.',
    k: 'A',
    exp: 'Jika m habis dibagi 3 dan 4, maka m habis dibagi KPK dari 3 dan 4, yaitu 12. Pernyataan (2) tidak cukup; contoh m = 18 habis dibagi 6 dan genap, tetapi tidak habis dibagi 12.'
  },
  {
    n: 32,
    q: 'Diketahui x > y. Berapakah nilai x − y?',
    s1: 'x + y = 14',
    s2: 'xy = 48',
    k: 'C',
    exp: 'Gabungkan: t² − 14t + 48 = 0, yaitu (t − 6)(t − 8) = 0. Nilai x dan y adalah 8 dan 6. Karena x > y, x = 8 dan y = 6, sehingga x − y = 2.'
  },
  {
    n: 33,
    q: 'Tiga bilangan bulat positif a, b, c merupakan tiga suku berurutan suatu barisan geometri. Berapakah nilai b?',
    s1: 'ac = 144',
    s2: 'a + c = 25',
    k: 'A',
    exp: 'Untuk tiga suku berurutan barisan geometri berlaku b² = ac. Dari (1), b² = 144 dan karena b positif, b = 12. Pernyataan (2) belum menentukan ac.'
  },
  {
    n: 34,
    q: 'Apakah harga suatu barang setelah diskon lebih dari Rp300.000?',
    s1: 'Harga awal barang Rp400.000.',
    s2: 'Diskon yang diberikan sebesar 20%.',
    k: 'C',
    exp: 'Harga awal saja tidak cukup dan persentase diskon saja tidak cukup. Jika digabungkan, diskon = 20% × 400.000 = 80.000 dan harga akhir = 320.000, yang lebih dari Rp300.000.'
  },
  {
    n: 35,
    q: 'Sebuah larutan hanya terdiri atas zat terlarut dan pelarut. Apakah konsentrasi zat terlarut lebih dari 30% volume?',
    s1: 'Volume zat terlarut adalah 15 liter dan total volume larutan 40 liter.',
    s2: 'Volume pelarut adalah 25 liter.',
    k: 'A',
    exp: 'Dari (1), konsentrasi = (15 / 40) × 100% = 37,5%, sehingga pertanyaan dapat dijawab. Pernyataan (2) saja tidak memberi volume zat terlarut atau total larutan.'
  },
  {
    n: 36,
    q: 'Diketahui x dan y merupakan bilangan real positif. Apakah x > y?',
    s1: 'x² > y²',
    s2: '1/x < 1/y',
    k: 'D',
    exp: 'Karena x dan y positif, x² > y² langsung berarti x > y. Untuk bilangan positif, fungsi 1/x menurun, sehingga 1/x < 1/y juga berarti x > y. Masing-masing cukup.'
  },
  {
    n: 37,
    q: 'Sebuah kotak hanya berisi bola merah dan bola biru. Berapakah jumlah seluruh bola?',
    s1: 'Rasio bola merah : bola biru = 2 : 3.',
    s2: 'Jumlah bola merah adalah 12.',
    k: 'C',
    exp: 'Dari rasio, 2 bagian = 12 sehingga 1 bagian = 6. Bola biru = 3 × 6 = 18 dan total = 12 + 18 = 30. Kedua pernyataan diperlukan.'
  },
  {
    n: 38,
    q: 'Berapakah luas sebuah persegi panjang?',
    s1: 'Keliling persegi panjang adalah 40 cm.',
    s2: 'Panjang diagonal persegi panjang adalah √208 cm.',
    k: 'C',
    exp: 'Misalkan panjang p dan lebar l. Dari (1), p + l = 20. Dari (2), p² + l² = 208. Gunakan (p + l)² = p² + l² + 2pl: 400 = 208 + 2pl, sehingga pl = 96. Jadi luas = 96 cm².'
  },
  {
    n: 39,
    q: 'Apakah x + y > 10?',
    s1: 'x > 6 dan y > 5.',
    s2: 'x + y = 12',
    k: 'D',
    exp: 'Dari (1), x + y > 11 sehingga pasti lebih dari 10. Dari (2), 12 > 10. Masing-masing cukup.'
  },
  {
    n: 40,
    q: 'Diketahui x < y, dengan x dan y bilangan bulat positif. Berapakah x + y?',
    s1: 'FPB dari x dan y adalah 6.',
    s2: 'KPK dari x dan y adalah 72.',
    k: 'E',
    exp: 'Tuliskan x = 6a dan y = 6b, dengan a dan b relatif prima. Karena KPK-nya 6ab = 72, maka ab = 12. Pasangan a dan b yang relatif prima adalah 1 dan 12 (sehingga x = 6, y = 72, jumlahnya 78) atau 3 dan 4 (sehingga x = 18, y = 24, jumlahnya 42). Nilai x + y tidak tunggal.'
  },
  {
    n: 41,
    q: 'Berapakah umur Andi sekarang?',
    s1: 'Jumlah umur Andi dan Budi adalah 50 tahun.',
    s2: 'Umur Andi 8 tahun lebih tua daripada Budi.',
    k: 'C',
    exp: 'Misalkan umur Andi A dan Budi B. A + B = 50 dan A = B + 8. Gabungkan: 2B + 8 = 50, sehingga B = 21 dan A = 29. Kedua pernyataan diperlukan.'
  },
  {
    n: 42,
    q: 'Kelas A terdiri atas 20 siswa dengan rata-rata 80. Berapakah rata-rata gabungan kelas A dan kelas B?',
    s1: 'Kelas B terdiri atas 30 siswa dengan rata-rata 70.',
    s2: 'Kelas B terdiri atas 30 siswa dengan total nilai 2.100.',
    k: 'D',
    exp: 'Total nilai kelas A = 20 × 80 = 1600. Dari (1), total B = 30 × 70 = 2100 dan rata-rata gabungan = 3700 / 50 = 74. Dari (2), total B langsung diketahui 2100 dengan jumlah 30 siswa. Masing-masing cukup.'
  },
  {
    n: 43,
    q: 'Diketahui x dan y bilangan bulat positif. Berapakah nilai x?',
    s1: 'x + y = 15',
    s2: 'KPK dari x dan y adalah 18.',
    k: 'E',
    exp: 'Pasangan positif yang memenuhi kedua syarat adalah 6 dan 9: 6 + 9 = 15 dan KPK dari 6 dan 9 adalah 18. Namun urutannya dapat x = 6, y = 9 atau x = 9, y = 6, sehingga x dapat bernilai 6 atau 9.'
  },
  {
    n: 44,
    q: 'Berapakah nilai x?',
    s1: 'x² − 10x + 21 = 0',
    s2: 'x > 5',
    k: 'C',
    exp: 'Dari (1), x = 3 atau 7. Pernyataan (2) sendiri belum cukup. Jika digabungkan dengan x > 5, hanya x = 7 yang memenuhi.'
  },
  {
    n: 45,
    q: 'Berapakah nilai bilangan bulat positif n?',
    s1: 'n merupakan faktor dari 24.',
    s2: '6 < n < 10',
    k: 'C',
    exp: 'Faktor positif 24 adalah 1, 2, 3, 4, 6, 8, 12, 24. Bilangan bulat antara 6 dan 10 adalah 7, 8, 9. Irisannya hanya n = 8.'
  },
  {
    n: 46,
    q: 'Berapakah nilai bilangan bulat positif n?',
    s1: 'n! (n faktorial) mempunyai tepat tiga angka nol di bagian akhir.',
    s2: '15 ≤ n ≤ 19',
    k: 'E',
    exp: 'Banyaknya angka nol di akhir n! sama dengan banyaknya faktor 5 di dalamnya, yaitu hasil bagi bulat n oleh 5, ditambah hasil bagi bulat n oleh 25, dan seterusnya. Untuk n = 15, 16, 17, 18, dan 19 hasilnya sama-sama tepat 3. Karena masih ada lima kemungkinan, kedua pernyataan bersama-sama belum cukup.'
  },
  {
    n: 47,
    q: 'Diketahui q > 0. Apakah p/q > 1?',
    s1: 'p − q > 0',
    s2: 'p = 1,2q',
    k: 'D',
    exp: 'Dari (1), p > q. Karena q > 0, p/q > 1. Dari (2), p/q = 1,2 > 1. Masing-masing cukup.'
  },
  {
    n: 48,
    q: 'Sebuah bus melakukan perjalanan antarkota. Apakah bus tiba sebelum pukul 17.00?',
    s1: 'Bus berangkat pukul 14.20.',
    s2: 'Lama perjalanan bus 2 jam 50 menit.',
    k: 'C',
    exp: 'Pernyataan (1) atau (2) sendiri belum cukup. Jika digabungkan, 14.20 + 2 jam 50 menit = 17.10. Jadi bus tidak tiba sebelum 17.00, dan pertanyaan dapat dijawab pasti.'
  },
  {
    n: 49,
    q: 'Berapakah nilai x + y, dengan x dan y bilangan real?',
    s1: 'x² + y² = 25',
    s2: 'xy = 12',
    k: 'E',
    exp: 'Gabungkan: (x + y)² = x² + y² + 2xy = 25 + 24 = 49. Maka x + y = 7 atau −7. Karena tanda x dan y tidak diketahui, nilai jumlah belum tunggal.'
  },
  {
    n: 50,
    q: 'Jika p dan q merupakan bilangan bulat positif, berapakah nilai p + q?',
    s1: 'p − q = 4',
    s2: 'pq = 45',
    k: 'C',
    exp: 'Pernyataan (1) sendiri belum cukup. Dari (2), pasangan faktor positif 45 antara lain (1, 45), (3, 15), dan (5, 9). Gabungkan dengan p − q = 4, diperoleh p = 9 dan q = 5, sehingga p + q = 14.'
  }
];

export const SEED_QUESTIONS: SeedQuestion[] = rawQuestions.map((item) => ({
  questionNumber: item.n,
  prompt: item.q,
  statement1: item.s1,
  statement2: item.s2,
  optionA: OPT_A,
  optionB: OPT_B,
  optionC: OPT_C,
  optionD: OPT_D,
  optionE: OPT_E,
  correctAnswer: item.k,
  explanation: item.exp
}));
