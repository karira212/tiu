import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  KeyRound,
  Lock,
  LogOut,
  Save,
  Search,
  Settings,
  ShieldAlert,
  Trash2,
  Unlock,
  Users
} from 'lucide-react';
import type { ExamConfig, OptionKey, QuestionWithKey, StudentSessionPublic, ViolationLog } from '../types.ts';

interface TeacherDashboardProps {
  onConfigSynced: (cfg: ExamConfig) => void;
}

type DashboardTab = 'monitor' | 'questions' | 'settings';
type StatusFilter = 'all' | 'active' | 'locked' | 'submitted';

function formatTimeShort(ts: number): string {
  return new Date(ts).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

function formatCountdown(endsAt: number, status: 'active' | 'submitted'): string {
  if (status === 'submitted') return 'Selesai';
  const diff = Math.max(0, Math.floor((endsAt - Date.now()) / 1000));
  const m = Math.floor(diff / 60);
  const s = diff % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({ onConfigSynced }) => {
  // Token kept strictly in React memory
  const [teacherToken, setTeacherToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<{ configured: boolean; envOverride: boolean } | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<DashboardTab>('monitor');
  const [sessions, setSessions] = useState<StudentSessionPublic[]>([]);
  const [violations, setViolations] = useState<ViolationLog[]>([]);
  const [questions, setQuestions] = useState<QuestionWithKey[]>([]);
  const [config, setConfig] = useState<ExamConfig | null>(null);
  const [unlockPin, setUnlockPin] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  // Question editor state
  const [questionSearch, setQuestionSearch] = useState('');
  const [editingQuestion, setEditingQuestion] = useState<QuestionWithKey | null>(null);
  const [savingQuestion, setSavingQuestion] = useState(false);

  // Settings form state
  const [settingsDraft, setSettingsDraft] = useState<{
    examTitle: string;
    durationMinutes: number;
    maxViolationsBeforeLock: number;
    allowPinUnlock: boolean;
    showExplanationAfterSubmit: boolean;
    isExamOpen: boolean;
    unlockPin: string;
  } | null>(null);
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  useEffect(() => {
    fetch('/api/teacher/auth-status')
      .then((res) => res.json())
      .then((data) => setAuthStatus(data))
      .catch(() => setAuthStatus({ configured: true, envOverride: false }));
  }, []);

  // Tick every 1 second for live remaining countdowns
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const loadTeacherState = useCallback(
    async (token: string) => {
      const res = await fetch('/api/teacher/state', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.status === 401) {
        setTeacherToken(null);
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setSessions(data.sessions ?? []);
      setViolations(data.violations ?? []);
      setQuestions(data.questions ?? []);
      if (data.config) {
        setConfig(data.config);
        onConfigSynced(data.config);
        setSettingsDraft({
          examTitle: data.config.examTitle,
          durationMinutes: data.config.durationMinutes,
          maxViolationsBeforeLock: data.config.maxViolationsBeforeLock,
          allowPinUnlock: data.config.allowPinUnlock,
          showExplanationAfterSubmit: data.config.showExplanationAfterSubmit,
          isExamOpen: data.config.isExamOpen,
          unlockPin: data.unlockPin ?? ''
        });
      }
      if (typeof data.unlockPin === 'string') setUnlockPin(data.unlockPin);
    },
    [onConfigSynced]
  );

  // WebSocket live subscription for Teacher Dashboard
  useEffect(() => {
    if (!teacherToken) return;

    loadTeacherState(teacherToken);

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws?role=teacher&token=${encodeURIComponent(teacherToken)}`;

    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      ws = new WebSocket(wsUrl);
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'teacher:init') {
            setSessions(msg.sessions ?? []);
            setViolations(msg.violations ?? []);
            if (msg.config) {
              setConfig(msg.config);
              onConfigSynced(msg.config);
            }
            if (typeof msg.unlockPin === 'string') setUnlockPin(msg.unlockPin);
          } else if (msg.type === 'session:created' && msg.session) {
            setSessions((prev) => {
              if (prev.some((s) => s.id === msg.session.id)) return prev;
              return [msg.session, ...prev];
            });
          } else if (msg.type === 'session:updated' && msg.session) {
            setSessions((prev) => {
              const exists = prev.some((s) => s.id === msg.session.id);
              if (!exists) return [msg.session, ...prev];
              return prev.map((s) => (s.id === msg.session.id ? msg.session : s));
            });
          } else if (msg.type === 'session:deleted') {
            setSessions((prev) => prev.filter((s) => s.id !== msg.sessionId));
          } else if (msg.type === 'sessions:bulk') {
            if (Array.isArray(msg.sessions)) setSessions(msg.sessions);
            if (Array.isArray(msg.violations)) setViolations(msg.violations);
          } else if (msg.type === 'violation:logged' && msg.violation) {
            setViolations((prev) => {
              if (prev.some((v) => v.id === msg.violation.id)) return prev;
              return [msg.violation, ...prev].slice(0, 80);
            });
          } else if (msg.type === 'config:updated' && msg.config) {
            setConfig(msg.config);
            onConfigSynced(msg.config);
            if (typeof msg.unlockPin === 'string') setUnlockPin(msg.unlockPin);
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [teacherToken, loadTeacherState, onConfigSynced]);

  const handleSetupPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passcodeInput.length < 4) {
      setAuthError('Passcode minimal 4 karakter.');
      return;
    }
    if (passcodeInput !== confirmPasscode) {
      setAuthError('Konfirmasi passcode tidak cocok.');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await fetch('/api/teacher/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput })
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error ?? 'Gagal menyimpan passcode.');
        return;
      }
      setTeacherToken(data.token);
      setPasscodeInput('');
      setConfirmPasscode('');
      setAuthStatus({ configured: true, envOverride: false });
    } catch {
      setAuthError('Gagal terhubung ke server.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await fetch('/api/teacher/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput })
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error ?? 'Passcode salah.');
        return;
      }
      setTeacherToken(data.token);
      setPasscodeInput('');
    } catch {
      setAuthError('Gagal terhubung ke server.');
    } finally {
      setAuthLoading(false);
    }
  };

  const callTeacherAction = async (url: string, method = 'POST', body?: unknown) => {
    if (!teacherToken) return;
    await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`
      },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsDraft || !teacherToken) return;
    setSettingsMessage(null);
    const res = await fetch('/api/teacher/config', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`
      },
      body: JSON.stringify(settingsDraft)
    });
    const data = await res.json();
    if (res.ok) {
      if (data.config) {
        setConfig(data.config);
        onConfigSynced(data.config);
      }
      if (typeof data.unlockPin === 'string') setUnlockPin(data.unlockPin);
      setSettingsMessage('Pengaturan ujian berhasil disimpan ke SQLite.');
    } else {
      setSettingsMessage(data.error ?? 'Gagal menyimpan pengaturan.');
    }
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingQuestion || !teacherToken) return;
    setSavingQuestion(true);
    try {
      const res = await fetch(`/api/teacher/questions/${editingQuestion.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${teacherToken}`
        },
        body: JSON.stringify(editingQuestion)
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.questions)) {
        setQuestions(data.questions);
        setEditingQuestion(null);
      }
    } finally {
      setSavingQuestion(false);
    }
  };

  const handleExportCsv = () => {
    const header = ['Nama', 'Kelas', 'NIS', 'Status', 'Terjawab', 'Benar', 'Nilai (0-100)', 'Poin TIU', 'Pelanggaran', 'Terkunci'];
    const rows = sessions.map((s) => [
      `"${s.studentName.replace(/"/g, '""')}"`,
      `"${s.studentClass.replace(/"/g, '""')}"`,
      `"${s.studentNis.replace(/"/g, '""')}"`,
      s.status === 'submitted' ? 'Selesai' : s.isLocked ? 'Terkunci' : 'Mengerjakan',
      `${s.answeredCount}/${s.totalQuestions}`,
      String(s.correctCount),
      String(s.score),
      String(s.tiuPoints),
      String(s.violationCount),
      s.isLocked ? 'Ya' : 'Tidak'
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nilai-cbt-kecukupan-data-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const filteredSessions = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return sessions.filter((s) => {
      if (statusFilter === 'active' && (s.status !== 'active' || s.isLocked)) return false;
      if (statusFilter === 'locked' && !s.isLocked) return false;
      if (statusFilter === 'submitted' && s.status !== 'submitted') return false;
      if (!q) return true;
      return (
        s.studentName.toLowerCase().includes(q) ||
        s.studentClass.toLowerCase().includes(q) ||
        s.studentNis.toLowerCase().includes(q)
      );
    });
  }, [sessions, searchQuery, statusFilter]);

  const filteredQuestions = useMemo(() => {
    const q = questionSearch.toLowerCase().trim();
    if (!q) return questions;
    return questions.filter(
      (item) =>
        String(item.questionNumber).includes(q) ||
        item.prompt.toLowerCase().includes(q) ||
        item.statement1.toLowerCase().includes(q) ||
        item.statement2.toLowerCase().includes(q)
    );
  }, [questions, questionSearch]);

  const stats = useMemo(() => {
    const total = sessions.length;
    const active = sessions.filter((s) => s.status === 'active' && !s.isLocked).length;
    const locked = sessions.filter((s) => s.isLocked).length;
    const submitted = sessions.filter((s) => s.status === 'submitted').length;
    const avgScore =
      total > 0 ? Math.round(sessions.reduce((acc, s) => acc + s.score, 0) / total) : 0;
    return { total, active, locked, submitted, avgScore };
  }, [sessions]);

  const selectedSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) ?? null,
    [sessions, selectedSessionId]
  );

  // Auth Gate
  if (!teacherToken) {
    if (!authStatus) {
      return (
        <div className="mx-auto max-w-md px-4 py-16 text-center text-sm text-slate-500">
          Memeriksa status akses pengawas...
        </div>
      );
    }

    return (
      <div className="mx-auto max-w-md px-4 py-12 sm:py-16">
        <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex items-center gap-2.5 text-slate-900">
            <KeyRound className="h-5 w-5 text-blue-700" />
            <h1 className="text-xl font-bold">
              {authStatus.configured ? 'Masuk Dashboard Guru' : 'Aktivasi Passcode Guru'}
            </h1>
          </div>

          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {authStatus.configured
              ? 'Masukkan passcode pengawas untuk memantau jalannya ujian, nilai real-time, dan kontrol kunci layar.'
              : 'Buat passcode guru pertama kali untuk mengamankan dashboard pengawas dan pengaturan ujian.'}
          </p>

          {authError && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
              {authError}
            </div>
          )}

          {authStatus.configured ? (
            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              <div>
                <label htmlFor="teacherPasscode" className="block text-sm font-medium text-slate-700">
                  Passcode Pengawas
                </label>
                <input
                  id="teacherPasscode"
                  type="password"
                  required
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="Masukkan passcode"
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:bg-blue-400"
              >
                {authLoading ? 'Memverifikasi...' : 'Buka Dashboard Guru'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleSetupPasscode} className="mt-5 space-y-4">
              <div>
                <label htmlFor="newPasscode" className="block text-sm font-medium text-slate-700">
                  Passcode Baru (min. 4 karakter)
                </label>
                <input
                  id="newPasscode"
                  type="password"
                  required
                  minLength={4}
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="Buat passcode pengawas"
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
              <div>
                <label htmlFor="confirmPasscode" className="block text-sm font-medium text-slate-700">
                  Konfirmasi Passcode
                </label>
                <input
                  id="confirmPasscode"
                  type="password"
                  required
                  minLength={4}
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Ulangi passcode"
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:bg-blue-400"
              >
                {authLoading ? 'Menyimpan...' : 'Simpan & Masuk Dashboard'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {/* Top Dashboard Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="text-xs font-medium text-slate-500">
            Dashboard Pengawas Ujian · PIN Buka Kunci:{' '}
            <span className="font-mono font-semibold text-slate-900">{unlockPin || '-'}</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Pemantauan CBT Real-Time</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {config?.globalLock ? (
            <button
              type="button"
              onClick={() => callTeacherAction('/api/teacher/unlock-all')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
            >
              <Unlock className="h-3.5 w-3.5" />
              <span>Buka Semua Layar</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => callTeacherAction('/api/teacher/lock-all')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Kunci Semua Layar</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Unduh CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setTeacherToken(null)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </div>

      {/* 4-Column Live KPI Strip */}
      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Peserta</span>
            <Users className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">{stats.total}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Sedang Mengerjakan</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">{stats.active}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Layar Terkunci</span>
            <Lock className="h-4 w-4 text-red-600" />
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-red-600 tabular-nums">{stats.locked}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Rata-rata Nilai Live</span>
            <ShieldAlert className="h-4 w-4 text-blue-700" />
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-blue-700 tabular-nums">
            {stats.avgScore}
            <span className="ml-1.5 text-xs font-normal text-slate-500">({stats.submitted} selesai)</span>
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="mt-6 flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('monitor')}
          className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'monitor' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Pemantauan Real-Time
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('questions')}
          className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'questions' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Bank Soal &amp; Kunci ({questions.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'settings' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Settings className="h-3.5 w-3.5" />
          <span>Pengaturan Ujian</span>
        </button>
      </div>

      {/* TAB 1: REAL-TIME MONITORING */}
      {activeTab === 'monitor' && (
        <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Student Monitoring Table */}
          <div className="xl:col-span-8">
            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama, kelas, atau NIS..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {(
                    [
                      { id: 'all', label: 'Semua' },
                      { id: 'active', label: 'Aktif' },
                      { id: 'locked', label: 'Terkunci' },
                      { id: 'submitted', label: 'Selesai' }
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStatusFilter(f.id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        statusFilter === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredSessions.length === 0 ? (
                <div className="px-6 py-12 text-center text-sm text-slate-500">
                  Belum ada peserta yang sesuai dengan filter saat ini. Buka tab <strong>Ujian Siswa</strong> untuk memulai simulasi ujian.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                        <th className="px-4 py-3">Peserta</th>
                        <th className="px-3 py-3">Status</th>
                        <th className="px-3 py-3 text-right">Progres</th>
                        <th className="px-3 py-3 text-right">Nilai Live</th>
                        <th className="px-3 py-3 text-right">Pelanggaran</th>
                        <th className="px-3 py-3 text-right">Sisa Waktu</th>
                        <th className="px-4 py-3 text-right">Kontrol</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredSessions.map((s) => {
                        void nowTick;
                        return (
                          <tr key={s.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3">
                              <div className="font-semibold text-slate-900">{s.studentName}</div>
                              <div className="text-[11px] text-slate-500">
                                {s.studentClass} · <span className="font-mono">{s.studentNis}</span>
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              {s.isLocked ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-red-700 whitespace-nowrap">
                                  <Lock className="h-3.5 w-3.5" />
                                  Terkunci
                                </span>
                              ) : s.status === 'submitted' ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-blue-700 whitespace-nowrap">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Selesai
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 whitespace-nowrap">
                                  Mengerjakan
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-slate-700 tabular-nums">
                              {s.answeredCount}/{s.totalQuestions}
                            </td>
                            <td className="px-3 py-3 text-right">
                              <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">{s.score}</div>
                              <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                                {s.correctCount} B · {s.tiuPoints} Poin
                              </div>
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums">
                              <span
                                className={
                                  s.violationCount > 0 ? 'font-semibold text-amber-700' : 'text-slate-500'
                                }
                              >
                                {s.violationCount}x
                              </span>
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-slate-700 tabular-nums">
                              {formatCountdown(s.endsAt, s.status)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {s.status === 'active' &&
                                  (s.isLocked ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        callTeacherAction(`/api/teacher/sessions/${s.id}/unlock`, 'POST', {
                                          resetViolations: false
                                        })
                                      }
                                      title="Buka Kunci Layar"
                                      className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
                                    >
                                      <Unlock className="h-3 w-3" />
                                      <span>Buka</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        callTeacherAction(`/api/teacher/sessions/${s.id}/lock`, 'POST', {
                                          reason: 'Layar dikunci manual oleh Pengawas/Guru.'
                                        })
                                      }
                                      title="Kunci Layar Siswa"
                                      className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap"
                                    >
                                      <Lock className="h-3 w-3" />
                                      <span>Kunci</span>
                                    </button>
                                  ))}

                                <button
                                  type="button"
                                  onClick={() => setSelectedSessionId(s.id)}
                                  title="Lihat Detail Jawaban"
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                                >
                                  <Eye className="h-3 w-3" />
                                  <span>Detail</span>
                                </button>

                                {s.status === 'active' && (
                                  <button
                                    type="button"
                                    onClick={() => callTeacherAction(`/api/teacher/sessions/${s.id}/force-submit`)}
                                    title="Akhiri Ujian Paksa"
                                    className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                                  >
                                    Akhiri
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => callTeacherAction(`/api/teacher/sessions/${s.id}`, 'DELETE')}
                                  title="Hapus Sesi"
                                  className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:border-red-200 hover:text-red-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Live Violation & Anti-Cheat Log */}
          <div className="xl:col-span-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  <span>Log Anti-Kecurangan Real-Time</span>
                </h2>
                <span className="font-mono text-xs text-slate-500 tabular-nums">{violations.length}</span>
              </div>

              {violations.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Belum ada aktivitas mencurigakan atau pelanggaran keluar tab yang tercatat.
                </div>
              ) : (
                <div className="mt-3 max-h-[520px] divide-y divide-slate-100 overflow-y-auto pr-1">
                  {violations.map((v) => (
                    <div key={v.id} className="py-3 first:pt-0">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900">{v.studentName}</span>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {formatTimeShort(v.createdAt)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">{v.studentClass}</div>
                      <p className="mt-1 text-xs leading-relaxed text-amber-900">{v.details}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: QUESTION BANK & KEYS */}
      {activeTab === 'questions' && (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Bank Soal TIU Kecukupan Data</h2>
              <p className="text-xs text-slate-500">
                Seluruh 50 soal pilihan ganda, kunci jawaban, dan pembahasan tersimpan di SQLite.
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={questionSearch}
                onChange={(e) => setQuestionSearch(e.target.value)}
                placeholder="Cari nomor atau teks soal..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-4 divide-y divide-slate-200">
            {filteredQuestions.map((q) => (
              <div key={q.id} className="py-4 first:pt-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-blue-700">Soal #{q.questionNumber}</span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="font-mono font-semibold text-emerald-700">Kunci: {q.correctAnswer}</span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-slate-900">{q.prompt}</p>
                    <div className="mt-1.5 space-y-1 text-xs text-slate-600">
                      <div>
                        <span className="font-mono font-semibold text-slate-800">(1)</span> {q.statement1}
                      </div>
                      <div>
                        <span className="font-mono font-semibold text-slate-800">(2)</span> {q.statement2}
                      </div>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-500">
                      <strong className="text-slate-700">Pembahasan:</strong> {q.explanation}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingQuestion(q)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0"
                  >
                    Edit Soal
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: EXAM SETTINGS */}
      {activeTab === 'settings' && settingsDraft && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSaveSettings}
            className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-8"
          >
            <h2 className="text-lg font-semibold text-slate-900">Pengaturan Waktu &amp; Keamanan Ujian</h2>
            <p className="mt-1 text-xs text-slate-500">
              Perubahan langsung diterapkan ke sistem SQLite dan disinkronkan ke peserta.
            </p>

            {settingsMessage && (
              <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
                {settingsMessage}
              </div>
            )}

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">Judul Ujian</label>
                <input
                  type="text"
                  required
                  value={settingsDraft.examTitle}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, examTitle: e.target.value })}
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Durasi Pengerjaan (Menit)</label>
                <input
                  type="number"
                  min={1}
                  max={300}
                  required
                  value={settingsDraft.durationMinutes}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, durationMinutes: Number(e.target.value) })
                  }
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Batas Keluar Tab Sebelum Kunci Otomatis
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  required
                  value={settingsDraft.maxViolationsBeforeLock}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, maxViolationsBeforeLock: Number(e.target.value) })
                  }
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  PIN Buka Kunci Layar (4–8 Digit Angka)
                </label>
                <input
                  type="text"
                  pattern="\d{4,8}"
                  required
                  value={settingsDraft.unlockPin}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, unlockPin: e.target.value })}
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-5 space-y-3 border-t border-slate-200 pt-5 text-sm text-slate-700">
              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={settingsDraft.isExamOpen}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, isExamOpen: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span>Buka pendaftaran ujian untuk siswa baru</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={settingsDraft.allowPinUnlock}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, allowPinUnlock: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span>Izinkan siswa membuka kunci layar menggunakan PIN dari pengawas</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={settingsDraft.showExplanationAfterSubmit}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, showExplanationAfterSubmit: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span>Tampilkan kunci jawaban dan pembahasan ke siswa setelah mengumpulkan</span>
              </label>
            </div>

            <div className="mt-6 flex items-center justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
              >
                <Save className="h-4 w-4" />
                <span>Simpan Pengaturan</span>
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-4">
            <h3 className="text-base font-semibold text-slate-900">Manajemen Data Sesi</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Gunakan fitur ini apabila ingin memulai sesi tryout gelombang baru dengan membersihkan riwayat peserta sebelumnya.
            </p>
            {!confirmResetAll ? (
              <button
                type="button"
                onClick={() => setConfirmResetAll(true)}
                className="mt-5 w-full rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                Hapus Semua Data Peserta
              </button>
            ) : (
              <div className="mt-5 space-y-2 rounded-lg border border-red-200 bg-red-50 p-4">
                <p className="text-xs font-medium text-red-900">
                  Yakin ingin menghapus semua sesi peserta, jawaban, dan log pelanggaran?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await callTeacherAction('/api/teacher/sessions/clear-all');
                      setConfirmResetAll(false);
                    }}
                    className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    Ya, Hapus Semua
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetAll(false)}
                    className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                  >
                    Batal
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Student Detail Modal */}
      {selectedSession && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">{selectedSession.studentName}</h3>
                <div className="text-xs text-slate-500">
                  {selectedSession.studentClass} · NIS {selectedSession.studentNis} · Nilai Live:{' '}
                  <strong className="font-mono text-blue-700">{selectedSession.score}</strong> ({selectedSession.correctCount}/
                  {selectedSession.totalQuestions} benar)
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSessionId(null)}
                className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Tutup
              </button>
            </div>

            <div className="mt-4">
              <div className="text-xs font-semibold text-slate-700">Peta Jawaban Peserta (1–{questions.length})</div>
              <div className="mt-2 grid grid-cols-5 gap-1.5 sm:grid-cols-10">
                {questions.map((q) => {
                  const ans = selectedSession.answers[q.id];
                  const isRight = ans === q.correctAnswer;
                  return (
                    <div
                      key={q.id}
                      className={`rounded border px-1.5 py-1 text-center font-mono text-[11px] tabular-nums ${
                        !ans
                          ? 'border-slate-200 bg-slate-50 text-slate-400'
                          : isRight
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-red-200 bg-red-50 text-red-800'
                      }`}
                    >
                      {q.questionNumber}:{ans ?? '-'}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-5 border-t border-slate-200 pt-4">
              <div className="text-xs font-semibold text-slate-700">
                Riwayat Pelanggaran ({selectedSession.violationCount}x)
              </div>
              <div className="mt-2 max-h-48 space-y-2 overflow-y-auto">
                {violations.filter((v) => v.sessionId === selectedSession.id).length === 0 ? (
                  <p className="text-xs text-slate-500">Tidak ada pelanggaran tercatat untuk peserta ini.</p>
                ) : (
                  violations
                    .filter((v) => v.sessionId === selectedSession.id)
                    .map((v) => (
                      <div key={v.id} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                        <span className="font-mono text-slate-500">{formatTimeShort(v.createdAt)}</span> —{' '}
                        <span className="text-slate-800">{v.details}</span>
                      </div>
                    ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Question Edit Modal */}
      {editingQuestion && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleSaveQuestion}
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6"
          >
            <h3 className="text-lg font-bold text-slate-900">Edit Soal #{editingQuestion.questionNumber}</h3>
            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Pertanyaan</label>
                <textarea
                  rows={2}
                  required
                  value={editingQuestion.prompt}
                  onChange={(e) => setEditingQuestion({ ...editingQuestion, prompt: e.target.value })}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Pernyataan (1)</label>
                <input
                  type="text"
                  required
                  value={editingQuestion.statement1}
                  onChange={(e) => setEditingQuestion({ ...editingQuestion, statement1: e.target.value })}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Pernyataan (2)</label>
                <input
                  type="text"
                  required
                  value={editingQuestion.statement2}
                  onChange={(e) => setEditingQuestion({ ...editingQuestion, statement2: e.target.value })}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Kunci Jawaban</label>
                <select
                  value={editingQuestion.correctAnswer}
                  onChange={(e) =>
                    setEditingQuestion({ ...editingQuestion, correctAnswer: e.target.value as OptionKey })
                  }
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                >
                  {(['A', 'B', 'C', 'D', 'E'] as OptionKey[]).map((k) => (
                    <option key={k} value={k}>
                      Opsi {k}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Pembahasan</label>
                <textarea
                  rows={3}
                  required
                  value={editingQuestion.explanation}
                  onChange={(e) => setEditingQuestion({ ...editingQuestion, explanation: e.target.value })}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingQuestion}
                className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                {savingQuestion ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
