import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, RotateCcw, ShieldAlert, XCircle, MinusCircle } from 'lucide-react';
import type { GradedQuestionReview, OptionKey, StudentSessionPublic } from '../types.ts';

interface StudentResultProps {
  session: StudentSessionPublic;
  sessionToken: string;
  onBackToHome: () => void;
  onViewScoreboard: () => void;
}

const OPTION_LABELS: Record<OptionKey, string> = {
  A: 'Pernyataan (1) saja cukup, tetapi pernyataan (2) saja tidak cukup.',
  B: 'Pernyataan (2) saja cukup, tetapi pernyataan (1) saja tidak cukup.',
  C: 'Kedua pernyataan bersama-sama cukup, tetapi masing-masing pernyataan saja tidak cukup.',
  D: 'Masing-masing pernyataan (1) maupun (2) saja sudah cukup.',
  E: 'Kedua pernyataan, baik sendiri-sendiri maupun bersama-sama, tidak cukup.'
};

export const StudentResult: React.FC<StudentResultProps> = ({
  session,
  sessionToken,
  onBackToHome,
  onViewScoreboard
}) => {
  const [review, setReview] = useState<GradedQuestionReview[]>([]);
  const [showExplanation, setShowExplanation] = useState(true);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'correct' | 'wrong' | 'empty'>('all');

  useEffect(() => {
    let active = true;
    fetch(`/api/sessions/${session.id}/review`, {
      headers: { Authorization: `Bearer ${sessionToken}` }
    })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setShowExplanation(Boolean(data.showExplanation));
        if (Array.isArray(data.review)) {
          setReview(data.review);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session.id, sessionToken]);

  const filteredReview = review.filter((item) => {
    if (filter === 'correct') return item.isCorrect;
    if (filter === 'wrong') return item.studentAnswer !== null && !item.isCorrect;
    if (filter === 'empty') return item.studentAnswer === null;
    return true;
  });

  const wrongCount = Math.max(0, session.answeredCount - session.correctCount);
  const emptyCount = Math.max(0, session.totalQuestions - session.answeredCount);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      {/* Score Summary Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <div className="text-xs font-medium text-slate-500">
              Hasil Penilaian Otomatis · {session.studentClass} · NIS {session.studentNis}
            </div>
            <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">{session.studentName}</h1>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onViewScoreboard}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Lihat Papan Nilai Real-Time
            </button>
            <button
              type="button"
              onClick={onBackToHome}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Halaman Utama</span>
            </button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Award className="h-3.5 w-3.5 text-blue-700" />
              <span>Nilai Akhir</span>
            </div>
            <div className="mt-1 font-mono text-3xl font-bold text-blue-700 tabular-nums">{session.score}</div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="text-xs font-medium text-slate-500">Poin TIU (SKD)</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {session.tiuPoints}
              <span className="text-sm font-normal text-slate-500"> / {session.totalQuestions * 5}</span>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="text-xs font-medium text-emerald-700">Benar</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
              {session.correctCount}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="text-xs font-medium text-red-700">Salah / Kosong</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-red-700 tabular-nums">
              {wrongCount} / {emptyCount}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
              <span>Pelanggaran Tab</span>
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {session.violationCount}x
            </div>
          </div>
        </div>
      </div>

      {/* Answer Key & Explanations */}
      {loading ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Memuat rincian pembahasan soal...
        </div>
      ) : !showExplanation ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Pembahasan soal saat ini disembunyikan oleh pengawas. Nilai Anda sudah tersimpan dan tampil pada dashboard guru secara real-time.
        </div>
      ) : (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Kunci Jawaban &amp; Pembahasan Lengkap</h2>
              <p className="text-xs text-slate-500">Evaluasi jawaban Anda untuk setiap nomor soal kecukupan data.</p>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: 'all', label: `Semua (${review.length})` },
                  { id: 'correct', label: `Benar (${session.correctCount})` },
                  { id: 'wrong', label: `Salah (${wrongCount})` },
                  { id: 'empty', label: `Kosong (${emptyCount})` }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    filter === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 divide-y divide-slate-200">
            {filteredReview.map((item) => (
              <div key={item.id} className="py-5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      Soal #{item.questionNumber}
                    </span>
                    {item.isCorrect ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Benar
                      </span>
                    ) : item.studentAnswer === null ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                        <MinusCircle className="h-3.5 w-3.5" />
                        Tidak Dijawab
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                        <XCircle className="h-3.5 w-3.5" />
                        Salah
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 font-mono text-xs">
                    <span className="text-slate-600">
                      Jawaban Anda:{' '}
                      <strong className={item.isCorrect ? 'text-emerald-700' : 'text-red-700'}>
                        {item.studentAnswer ?? '-'}
                      </strong>
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-900">
                      Kunci: <strong className="text-blue-700">{item.correctAnswer}</strong>
                    </span>
                  </div>
                </div>

                <p className="mt-2 text-sm font-medium text-slate-900">{item.prompt}</p>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <span className="font-mono font-semibold text-slate-900">(1)</span> {item.statement1}
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <span className="font-mono font-semibold text-slate-900">(2)</span> {item.statement2}
                  </div>
                </div>

                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs leading-relaxed text-slate-700">
                  <div className="font-semibold text-slate-900">
                    Kunci {item.correctAnswer}: {OPTION_LABELS[item.correctAnswer]}
                  </div>
                  <div className="mt-1">{item.explanation}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
