import React, { useState } from 'react';
import { Clock, ShieldAlert, Lock, CheckCircle2, ArrowRight, BookOpen } from 'lucide-react';
import type { ExamConfig } from '../types.ts';

interface StudentLobbyProps {
  config: ExamConfig;
  totalQuestions: number;
  onStartExam: (payload: { studentName: string; studentClass: string; studentNis: string }) => Promise<void>;
  loading: boolean;
  error: string | null;
}

export const StudentLobby: React.FC<StudentLobbyProps> = ({
  config,
  totalQuestions,
  onStartExam,
  loading,
  error
}) => {
  const [studentName, setStudentName] = useState('');
  const [studentClass, setStudentClass] = useState('');
  const [studentNis, setStudentNis] = useState('');
  const [agreedRules, setAgreedRules] = useState(true);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agreedRules) return;
    await onStartExam({
      studentName: studentName.trim(),
      studentClass: studentClass.trim(),
      studentNis: studentNis.trim()
    });
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-stretch">
        {/* Left Zone: Exam Brief & Anti-Cheat Rules */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-7">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
              <span>TIU · SKD CPNS</span>
              <span aria-hidden="true">/</span>
              <span>Penalaran Kuantitatif</span>
              <span aria-hidden="true">/</span>
              <span>{totalQuestions} Soal Pilihan Ganda</span>
            </div>

            <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl [text-wrap:balance]">
              {config.examTitle}
            </h1>

            <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
              Setiap soal terdiri atas satu pertanyaan dan dua pernyataan, yaitu Pernyataan (1) dan Pernyataan (2).
              Tentukan kecukupan data dari kedua pernyataan tersebut untuk menjawab pertanyaan dengan memilih opsi A hingga E.
            </p>

            <div className="mt-6 border-t border-slate-200 pt-6">
              <h2 className="text-sm font-semibold text-slate-900">Tata Tertib &amp; Sistem Pengawasan Ujian</h2>
              <ul className="mt-3 space-y-3 text-sm text-slate-600">
                <li className="flex items-start gap-3">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
                  <span>
                    Durasi pengerjaan adalah <strong className="font-semibold text-slate-900">{config.durationMinutes} menit</strong>.
                    Waktu berjalan otomatis di server dan jawaban dikumpulkan otomatis saat waktu habis.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    <strong className="font-semibold text-slate-900">Deteksi Keluar Tab Aktif:</strong> Berpindah tab, meminimalkan browser,
                    atau keluar dari layar penuh akan dicatat sebagai pelanggaran dan dilaporkan secara real-time ke pengawas.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <span>
                    <strong className="font-semibold text-slate-900">Kunci Layar Otomatis &amp; Jarak Jauh:</strong> Jika pelanggaran mencapai{' '}
                    <strong className="font-semibold text-slate-900">{config.maxViolationsBeforeLock} kali</strong> atau dikunci oleh pengawas,
                    layar ujian akan terkunci hingga dibuka kembali oleh guru.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    <strong className="font-semibold text-slate-900">Penilaian Otomatis Real-Time:</strong> Jawaban langsung dinilai sistem
                    (skala 0–100 dan poin TIU +5 per jawaban benar) dan dapat dipantau langsung oleh pengawas.
                  </span>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-6 border-t border-slate-200 pt-5">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <BookOpen className="h-4 w-4 shrink-0 text-slate-400" />
              <span>Petunjuk Opsi: A = (1) cukup · B = (2) cukup · C = (1)&amp;(2) bersama cukup · D = masing-masing cukup · E = tidak cukup</span>
            </div>
          </div>
        </div>

        {/* Right Zone: Student Login & Start Form */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Identitas Peserta Ujian</h2>
            <p className="mt-1 text-sm text-slate-500">
              Lengkapi data diri dengan benar sebelum memasuki ruang ujian CBT.
            </p>

            {!config.isExamOpen && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                Pendaftaran ujian saat ini sedang ditutup oleh pengawas. Silakan hubungi guru Anda.
              </div>
            )}

            {error && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="studentName" className="block text-sm font-medium text-slate-700">
                  Nama Lengkap
                </label>
                <input
                  id="studentName"
                  type="text"
                  required
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Contoh: Nadia Kusuma"
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>

              <div>
                <label htmlFor="studentClass" className="block text-sm font-medium text-slate-700">
                  Kelas / Kelompok Belajar
                </label>
                <input
                  id="studentClass"
                  type="text"
                  required
                  value={studentClass}
                  onChange={(e) => setStudentClass(e.target.value)}
                  placeholder="Contoh: XII IPA 2 / Batch SKD A"
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>

              <div>
                <label htmlFor="studentNis" className="block text-sm font-medium text-slate-700">
                  Nomor Peserta / NIS
                </label>
                <input
                  id="studentNis"
                  type="text"
                  required
                  value={studentNis}
                  onChange={(e) => setStudentNis(e.target.value)}
                  placeholder="Contoh: 20260145"
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 pt-1 text-xs leading-relaxed text-slate-600">
                <input
                  type="checkbox"
                  checked={agreedRules}
                  onChange={(e) => setAgreedRules(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                <span>
                  Saya siap mengerjakan ujian secara jujur serta menyetujui deteksi pindah tab dan penguncian layar otomatis selama ujian berlangsung.
                </span>
              </label>

              <button
                type="submit"
                disabled={loading || !config.isExamOpen || !agreedRules}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <span>{loading ? 'Menyiapkan Ruang Ujian...' : 'Mulai Ujian Sekarang'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>

          <p className="mt-5 border-t border-slate-200 pt-4 text-xs text-slate-500">
            Disarankan menggunakan mode layar penuh saat tombol mulai ditekan agar terhindar dari pemicu pindah jendela.
          </p>
        </div>
      </div>

      {/* 4-column summary metrics strip */}
      <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Jumlah Soal</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">{totalQuestions}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Durasi Ujian</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">{config.durationMinutes} mnt</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Batas Keluar Tab</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">{config.maxViolationsBeforeLock}x</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Skor Maksimal TIU</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">{totalQuestions * 5}</div>
        </div>
      </div>
    </div>
  );
};
