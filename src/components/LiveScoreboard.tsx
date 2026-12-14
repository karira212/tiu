import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Users } from 'lucide-react';

export interface ScoreboardEntry {
  id: string;
  studentName: string;
  studentClass: string;
  status: 'submitted';
  score: number;
  correctCount: number;
  totalQuestions: number;
  tiuPoints: number;
  submittedAt: number | null;
}

interface LiveScoreboardProps {
  initialEntries: ScoreboardEntry[];
  examTitle: string;
}

function formatClock(ts: number | null): string {
  if (!ts) return '-';
  return new Date(ts).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

export const LiveScoreboard: React.FC<LiveScoreboardProps> = ({ initialEntries, examTitle }) => {
  const [entries, setEntries] = useState<ScoreboardEntry[]>(initialEntries);

  useEffect(() => {
    setEntries(initialEntries);
  }, [initialEntries]);

  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws?role=scoreboard`;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      ws = new WebSocket(wsUrl);
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'scoreboard:updated' && Array.isArray(msg.scoreboard)) {
            setEntries(msg.scoreboard);
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, []);

  const averageScore =
    entries.length > 0
      ? Math.round(entries.reduce((acc, item) => acc + item.score, 0) / entries.length)
      : 0;
  const highestScore = entries.length > 0 ? Math.max(...entries.map((e) => e.score)) : 0;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-slate-500">Pembaruan Otomatis Real-Time</div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Papan Nilai Hasil Ujian</h1>
          <p className="mt-1 text-sm text-slate-600">{examTitle}</p>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Users className="h-4 w-4 text-blue-700" />
            <span>Peserta Selesai</span>
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">{entries.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Award className="h-4 w-4 text-emerald-600" />
            <span>Nilai Tertinggi</span>
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">{highestScore}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <CheckCircle2 className="h-4 w-4 text-slate-500" />
            <span>Rata-rata Kelas</span>
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">{averageScore}</div>
        </div>
      </div>

      <div className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {entries.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            Belum ada peserta yang mengumpulkan ujian. Nilai akan muncul otomatis secara real-time setelah peserta selesai mengerjakan.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Peringkat</th>
                  <th className="px-4 py-3">Nama Peserta</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3 text-right">Benar</th>
                  <th className="px-4 py-3 text-right">Poin TIU</th>
                  <th className="px-4 py-3 text-right">Nilai (0–100)</th>
                  <th className="px-4 py-3 text-right">Waktu Selesai</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {entries.map((row, idx) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700 tabular-nums">
                      #{idx + 1}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{row.studentName}</td>
                    <td className="px-4 py-3 text-slate-600">{row.studentClass}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">
                      {row.correctCount}/{row.totalQuestions}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">{row.tiuPoints}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-blue-700 tabular-nums">
                      {row.score}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-500 tabular-nums">
                      {formatClock(row.submittedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
