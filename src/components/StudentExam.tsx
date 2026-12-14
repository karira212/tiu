import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  KeyRound,
  Lock,
  Maximize2,
  Minimize2,
  Send,
  ShieldCheck
} from 'lucide-react';
import type { ExamConfig, OptionKey, QuestionPublic, StudentSessionPublic } from '../types.ts';

interface StudentExamProps {
  session: StudentSessionPublic;
  sessionToken: string;
  questions: QuestionPublic[];
  config: ExamConfig;
  onSessionChange: (updated: StudentSessionPublic) => void;
  onConfigChange: (updated: ExamConfig) => void;
  onSubmitted: (finalSession: StudentSessionPublic) => void;
}

function formatTimeRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const StudentExam: React.FC<StudentExamProps> = ({
  session,
  sessionToken,
  questions,
  config,
  onSessionChange,
  onConfigChange,
  onSubmitted
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flaggedIds, setFlaggedIds] = useState<Record<number, boolean>>({});
  const [remainingMs, setRemainingMs] = useState(() => Math.max(0, session.endsAt - Date.now()));
  const [warningBanner, setWarningBanner] = useState<string | null>(null);
  const [savingQuestionId, setSavingQuestionId] = useState<number | null>(null);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(document.fullscreenElement));
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [unlockingPin, setUnlockingPin] = useState(false);

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const lastViolationClientTsRef = useRef(0);
  const wasFullscreenRef = useRef(Boolean(document.fullscreenElement));

  const currentQuestion = questions[currentIndex];
  const answeredCount = Object.keys(session.answers).length;
  const totalQuestions = questions.length;

  // Countdown timer synced with server endsAt
  useEffect(() => {
    const tick = () => {
      const diff = Math.max(0, sessionRef.current.endsAt - Date.now());
      setRemainingMs(diff);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [session.endsAt]);

  // Real-time WebSocket connection for instant screen lock/unlock & forced submission
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws?role=student&sessionId=${encodeURIComponent(
      session.id
    )}&token=${encodeURIComponent(sessionToken)}`;

    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let closedByCleanup = false;

    const connect = () => {
      if (closedByCleanup) return;
      ws = new WebSocket(wsUrl);
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'student:sync') {
            if (msg.session) {
              onSessionChange(msg.session);
              if (msg.session.status === 'submitted') {
                onSubmitted(msg.session);
              }
            }
            if (msg.config) onConfigChange(msg.config);
          } else if (msg.type === 'session:locked') {
            onSessionChange({
              ...sessionRef.current,
              isLocked: true,
              lockReason: msg.lockReason ?? 'Layar ujian dikunci.',
              violationCount: typeof msg.violationCount === 'number' ? msg.violationCount : sessionRef.current.violationCount
            });
          } else if (msg.type === 'session:unlocked') {
            setPinInput('');
            setPinError(null);
            if (msg.session) {
              onSessionChange(msg.session);
            } else {
              onSessionChange({
                ...sessionRef.current,
                isLocked: false,
                lockReason: null
              });
            }
          } else if (msg.type === 'session:submitted') {
            if (msg.session) {
              onSubmitted(msg.session);
            }
          } else if (msg.type === 'config:updated' && msg.config) {
            onConfigChange(msg.config);
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        if (!closedByCleanup && sessionRef.current.status === 'active') {
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };
    };

    connect();
    return () => {
      closedByCleanup = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [session.id, sessionToken, onSessionChange, onConfigChange, onSubmitted]);

  // Report violation to server
  const reportViolation = useCallback(
    async (eventType: string, details: string) => {
      const cur = sessionRef.current;
      if (cur.status !== 'active') return;

      const now = Date.now();
      if (eventType !== 'shortcut_blocked' && now - lastViolationClientTsRef.current < 1200) {
        return;
      }
      if (eventType !== 'shortcut_blocked') {
        lastViolationClientTsRef.current = now;
      }

      try {
        const res = await fetch(`/api/sessions/${cur.id}/violation`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${sessionToken}`
          },
          body: JSON.stringify({ eventType, details })
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!data.deduped) {
          onSessionChange({
            ...sessionRef.current,
            violationCount: data.violationCount ?? sessionRef.current.violationCount,
            isLocked: Boolean(data.isLocked),
            lockReason: data.lockReason ?? sessionRef.current.lockReason
          });
          setWarningBanner(details);
        }
      } catch {
        // Network issue ignored gracefully
      }
    },
    [sessionToken, onSessionChange]
  );

  // Anti-cheat listeners: tab switch, window blur, fullscreen exit, copy/paste/devtools shortcuts, beforeunload
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden && sessionRef.current.status === 'active' && !sessionRef.current.isLocked) {
        reportViolation('tab_switch', 'Terdeteksi berpindah tab atau menyembunyikan jendela ujian.');
      }
    };

    const onWindowBlur = () => {
      if (sessionRef.current.status === 'active' && !sessionRef.current.isLocked) {
        reportViolation('window_blur', 'Jendela ujian kehilangan fokus (berpindah aplikasi/layar).');
      }
    };

    const onFullscreenChange = () => {
      const fsNow = Boolean(document.fullscreenElement);
      setIsFullscreen(fsNow);
      if (wasFullscreenRef.current && !fsNow && sessionRef.current.status === 'active' && !sessionRef.current.isLocked) {
        reportViolation('fullscreen_exit', 'Peserta keluar dari mode layar penuh (Fullscreen) saat ujian.');
      }
      wasFullscreenRef.current = fsNow;
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      setWarningBanner('Klik kanan dinonaktifkan selama ujian berlangsung.');
    };

    const onCopyCutPaste = (e: ClipboardEvent) => {
      e.preventDefault();
      reportViolation('shortcut_blocked', `Upaya ${e.type} diblokir oleh sistem anti-kecurangan.`);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const keyLower = e.key.toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;
      const blockedCombo =
        e.key === 'F12' ||
        (ctrlOrMeta && ['c', 'v', 'x', 'u', 'p', 's', 'a'].includes(keyLower)) ||
        (ctrlOrMeta && e.shiftKey && ['i', 'j', 'c'].includes(keyLower));

      if (blockedCombo) {
        e.preventDefault();
        reportViolation('shortcut_blocked', `Pintasan keyboard terlarang (${e.key}) diblokir.`);
        return;
      }

      if (sessionRef.current.isLocked || showSubmitConfirm) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === 'ArrowRight') {
        setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        setCurrentIndex((prev) => Math.max(0, prev - 1));
      }
    };

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (sessionRef.current.status === 'active') {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('copy', onCopyCutPaste);
    document.addEventListener('cut', onCopyCutPaste);
    document.addEventListener('paste', onCopyCutPaste);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('beforeunload', onBeforeUnload);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('copy', onCopyCutPaste);
      document.removeEventListener('cut', onCopyCutPaste);
      document.removeEventListener('paste', onCopyCutPaste);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [questions.length, reportViolation, showSubmitConfirm]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        wasFullscreenRef.current = true;
      } else {
        wasFullscreenRef.current = false;
        await document.exitFullscreen();
      }
    } catch {
      setWarningBanner('Mode layar penuh tidak didukung atau diblokir oleh jendela pratinjau.');
    }
  };

  const handleSelectOption = async (questionId: number, option: OptionKey) => {
    if (session.isLocked || session.status !== 'active') return;

    // Optimistic update
    const prevAnswers = session.answers;
    const nextAnswers = { ...prevAnswers, [questionId]: option };
    onSessionChange({
      ...session,
      answers: nextAnswers,
      answeredCount: Object.keys(nextAnswers).length
    });
    setSavingQuestionId(questionId);

    try {
      const res = await fetch(`/api/sessions/${session.id}/answer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`
        },
        body: JSON.stringify({ questionId, selectedOption: option })
      });
      if (res.status === 423) {
        onSessionChange({
          ...sessionRef.current,
          answers: prevAnswers,
          isLocked: true,
          lockReason: 'Layar ujian sedang dikunci.'
        });
        return;
      }
      if (!res.ok) {
        onSessionChange({ ...sessionRef.current, answers: prevAnswers });
        return;
      }
      const data = await res.json();
      if (data.answers) {
        onSessionChange({
          ...sessionRef.current,
          answers: data.answers,
          answeredCount: data.answeredCount ?? Object.keys(data.answers).length
        });
      }
    } catch {
      onSessionChange({ ...sessionRef.current, answers: prevAnswers });
    } finally {
      setSavingQuestionId(null);
    }
  };

  const handleSubmitExam = async () => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/sessions/${session.id}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`
        }
      });
      const data = await res.json();
      if (res.ok && data.session) {
        if (document.fullscreenElement) {
          wasFullscreenRef.current = false;
          document.exitFullscreen().catch(() => {});
        }
        onSubmitted(data.session);
      } else {
        setWarningBanner(data.error ?? 'Gagal mengumpulkan ujian.');
      }
    } catch {
      setWarningBanner('Koneksi terputus saat mengumpulkan ujian.');
    } finally {
      setSubmitting(false);
      setShowSubmitConfirm(false);
    }
  };

  const handlePinUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    setUnlockingPin(true);
    try {
      const res = await fetch(`/api/sessions/${session.id}/unlock-pin`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`
        },
        body: JSON.stringify({ pin: pinInput.trim() })
      });
      const data = await res.json();
      if (!res.ok) {
        setPinError(data.error ?? 'PIN salah.');
        return;
      }
      if (data.session) {
        onSessionChange(data.session);
      }
      setPinInput('');
    } catch {
      setPinError('Gagal menghubungi server.');
    } finally {
      setUnlockingPin(false);
    }
  };

  const optionList = useMemo(() => {
    if (!currentQuestion) return [];
    return [
      { key: 'A' as OptionKey, text: currentQuestion.optionA },
      { key: 'B' as OptionKey, text: currentQuestion.optionB },
      { key: 'C' as OptionKey, text: currentQuestion.optionC },
      { key: 'D' as OptionKey, text: currentQuestion.optionD },
      { key: 'E' as OptionKey, text: currentQuestion.optionE }
    ];
  }, [currentQuestion]);

  const timerUrgent = remainingMs <= 60_000;
  const timerWarning = remainingMs > 60_000 && remainingMs <= 300_000;

  if (!currentQuestion) return null;

  const selectedForCurrent = session.answers[currentQuestion.id];

  return (
    <div className="exam-protected min-h-screen bg-slate-50 pb-10">
      {/* Compact Sticky Exam Status Bar */}
      <div className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-slate-900">{config.examTitle}</div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="truncate font-medium text-slate-700">{session.studentName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{session.studentNis}</span>
              <span aria-hidden="true">·</span>
              <span>{session.studentClass}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Anti-cheat Violation Counter */}
            <div
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium tabular-nums ${
                session.violationCount > 0
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span className="whitespace-nowrap">
                Pelanggaran: {session.violationCount}/{config.maxViolationsBeforeLock}
              </span>
            </div>

            {/* Countdown Timer */}
            <div
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-sm font-semibold tabular-nums ${
                timerUrgent
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : timerWarning
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : 'border-slate-200 bg-slate-50 text-slate-900'
              }`}
            >
              <span className="whitespace-nowrap">{formatTimeRemaining(remainingMs)}</span>
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Keluar Layar Penuh' : 'Masuk Layar Penuh'}
              className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 sm:inline-flex"
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="whitespace-nowrap">{isFullscreen ? 'Normal' : 'Layar Penuh'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSubmitConfirm(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Kumpulkan</span>
            </button>
          </div>
        </div>
      </div>

      {/* Non-blocking Warning Banner */}
      {warningBanner && (
        <div className="mx-auto mt-4 max-w-7xl px-4 sm:px-6">
          <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900 sm:text-sm">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
              <span>{warningBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setWarningBanner(null)}
              className="text-xs font-semibold text-amber-800 underline hover:text-amber-950"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Main Two-Zone CAT Workspace */}
      <div className="mx-auto mt-6 grid max-w-7xl grid-cols-1 gap-6 px-4 sm:px-6 lg:grid-cols-12">
        {/* Left Zone: Question & Options */}
        <div className="lg:col-span-8">
          <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <div className="flex items-center gap-3">
                <span className="font-mono text-sm font-semibold text-blue-700 tabular-nums">
                  Soal {currentQuestion.questionNumber} / {totalQuestions}
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="text-xs text-slate-500">Kecukupan Data</span>
              </div>

              <div className="flex items-center gap-2">
                {savingQuestionId === currentQuestion.id ? (
                  <span className="text-xs text-slate-500">Menyimpan...</span>
                ) : selectedForCurrent ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Tersimpan ({selectedForCurrent})</span>
                  </span>
                ) : null}

                <button
                  type="button"
                  onClick={() =>
                    setFlaggedIds((prev) => ({
                      ...prev,
                      [currentQuestion.id]: !prev[currentQuestion.id]
                    }))
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    flaggedIds[currentQuestion.id]
                      ? 'border-amber-300 bg-amber-50 text-amber-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>{flaggedIds[currentQuestion.id] ? 'Ditandai Ragu' : 'Ragu-ragu'}</span>
                </button>
              </div>
            </div>

            {/* Question Prompt */}
            <div className="mt-6">
              <p className="text-base font-medium leading-relaxed text-slate-900 sm:text-lg">
                {currentQuestion.prompt}
              </p>

              {/* Statements (1) and (2) */}
              <div className="mt-5 space-y-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3.5">
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-sm font-semibold text-slate-900 shrink-0">(1)</span>
                    <span className="text-sm leading-relaxed text-slate-800 sm:text-base">
                      {currentQuestion.statement1}
                    </span>
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3.5">
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-sm font-semibold text-slate-900 shrink-0">(2)</span>
                    <span className="text-sm leading-relaxed text-slate-800 sm:text-base">
                      {currentQuestion.statement2}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Multiple Choice Options A-E */}
            <div className="mt-6 space-y-2.5">
              {optionList.map((opt) => {
                const isSelected = selectedForCurrent === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => handleSelectOption(currentQuestion.id, opt.key)}
                    className={`flex w-full items-start gap-3.5 rounded-lg border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                      isSelected
                        ? 'border-blue-700 bg-blue-50/70 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded border font-mono text-xs font-semibold ${
                        isSelected
                          ? 'border-blue-700 bg-blue-700 text-white'
                          : 'border-slate-300 bg-slate-50 text-slate-700'
                      }`}
                    >
                      {opt.key}
                    </span>
                    <span className="text-sm leading-relaxed sm:text-[15px]">{opt.text}</span>
                  </button>
                );
              })}
            </div>

            {/* Navigation Footer */}
            <div className="mt-8 flex items-center justify-between border-t border-slate-200 pt-5">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Sebelumnya</span>
              </button>

              {currentIndex < totalQuestions - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentIndex((i) => Math.min(totalQuestions - 1, i + 1))}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800"
                >
                  <span>Berikutnya</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowSubmitConfirm(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
                >
                  <Send className="h-4 w-4" />
                  <span>Selesai Ujian</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Zone: Question Palette & Progress */}
        <div className="lg:col-span-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-sm font-semibold text-slate-900">Navigasi Nomor Soal</h2>
              <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                {answeredCount}/{totalQuestions} Terjawab
              </span>
            </div>

            <div className="mt-4 grid grid-cols-5 gap-2 sm:grid-cols-10 lg:grid-cols-5">
              {questions.map((q, idx) => {
                const isCurrent = idx === currentIndex;
                const isAnswered = Boolean(session.answers[q.id]);
                const isFlagged = Boolean(flaggedIds[q.id]);

                let btnClass = 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100';
                if (isFlagged) {
                  btnClass = 'border-amber-400 bg-amber-50 text-amber-900';
                } else if (isAnswered) {
                  btnClass = 'border-blue-700 bg-blue-700 text-white';
                }

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`flex h-9 items-center justify-center rounded-lg border font-mono text-xs font-semibold tabular-nums transition-colors ${btnClass} ${
                      isCurrent ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                    }`}
                  >
                    {q.questionNumber}
                  </button>
                );
              })}
            </div>

            <div className="mt-5 space-y-2 border-t border-slate-200 pt-4 text-xs text-slate-600">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="inline-block h-3 w-3 rounded bg-blue-700" />
                  Sudah Dijawab
                </span>
                <span className="font-mono font-semibold tabular-nums">{answeredCount}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="inline-block h-3 w-3 rounded border border-amber-400 bg-amber-50" />
                  Ditandai Ragu-ragu
                </span>
                <span className="font-mono font-semibold tabular-nums">
                  {Object.values(flaggedIds).filter(Boolean).length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="inline-block h-3 w-3 rounded border border-slate-300 bg-slate-50" />
                  Belum Dijawab
                </span>
                <span className="font-mono font-semibold tabular-nums">{totalQuestions - answeredCount}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowSubmitConfirm(true)}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
            >
              <Send className="h-4 w-4" />
              <span>Kumpulkan Jawaban</span>
            </button>
          </div>
        </div>
      </div>

      {/* Submit Confirmation Modal */}
      {showSubmitConfirm && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="text-lg font-semibold text-slate-900">Konfirmasi Pengumpulan Ujian</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Anda telah menjawab <strong className="font-semibold text-slate-900">{answeredCount}</strong> dari{' '}
              <strong className="font-semibold text-slate-900">{totalQuestions}</strong> soal.
              {totalQuestions - answeredCount > 0 && (
                <> Masih ada {totalQuestions - answeredCount} soal yang belum dijawab.</>
              )}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Setelah dikumpulkan, nilai akan dihitung otomatis dan Anda tidak dapat mengubah jawaban lagi.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowSubmitConfirm(false)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Kembali Mengerjakan
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmitExam}
                className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:bg-blue-400"
              >
                {submitting ? 'Mengumpulkan...' : 'Ya, Kumpulkan Sekarang'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Screen Lock Overlay (Anti-Cheat / Teacher Remote Lock) */}
      {session.isLocked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/95 p-4 text-white">
          <div className="w-full max-w-lg rounded-xl border border-slate-800 bg-slate-900 p-6 sm:p-8">
            <div className="flex items-center gap-3 text-red-400">
              <Lock className="h-7 w-7 shrink-0" />
              <h2 className="text-xl font-bold text-white">Layar Ujian Dikunci</h2>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              {session.lockReason || 'Sesi ujian Anda sedang dikunci oleh sistem pengawasan atau guru pengawas.'}
            </p>

            <div className="mt-5 grid grid-cols-2 gap-3 rounded-lg border border-slate-800 bg-slate-950 p-4 text-xs">
              <div>
                <div className="text-slate-400">Peserta</div>
                <div className="mt-0.5 font-semibold text-white">{session.studentName}</div>
              </div>
              <div>
                <div className="text-slate-400">Jumlah Pelanggaran</div>
                <div className="mt-0.5 font-mono font-semibold text-amber-400 tabular-nums">
                  {session.violationCount} / {config.maxViolationsBeforeLock}
                </div>
              </div>
            </div>

            <div className="mt-5 rounded-lg border border-slate-800 bg-slate-950/60 px-4 py-3 text-xs text-slate-300">
              Layar akan terbuka otomatis saat guru mengklik tombol <strong className="text-white">Buka Kunci</strong> di Dashboard Pengawas.
            </div>

            {config.allowPinUnlock && !config.globalLock && (
              <form onSubmit={handlePinUnlock} className="mt-5 border-t border-slate-800 pt-5">
                <label htmlFor="unlockPinInput" className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <KeyRound className="h-3.5 w-3.5 text-slate-400" />
                  <span>Atau masukkan PIN Buka Kunci dari Pengawas</span>
                </label>
                {pinError && <p className="mt-2 text-xs text-red-400">{pinError}</p>}
                <div className="mt-2 flex gap-2">
                  <input
                    id="unlockPinInput"
                    type="text"
                    inputMode="numeric"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="Masukkan 6 digit PIN"
                    className="block w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 font-mono text-sm text-white placeholder:font-sans placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={unlockingPin || !pinInput.trim()}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    {unlockingPin ? 'Memeriksa...' : 'Buka Kunci'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
