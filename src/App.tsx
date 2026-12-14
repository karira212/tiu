import { useCallback, useEffect, useState } from 'react';
import { LiveScoreboard, type ScoreboardEntry } from './components/LiveScoreboard.tsx';
import { StudentExam } from './components/StudentExam.tsx';
import { StudentLobby } from './components/StudentLobby.tsx';
import { StudentResult } from './components/StudentResult.tsx';
import { TeacherDashboard } from './components/TeacherDashboard.tsx';
import type { ExamConfig, QuestionPublic, StudentSessionPublic } from './types.ts';

type ActiveRoute = 'student' | 'scoreboard' | 'teacher';

const DEFAULT_CONFIG: ExamConfig = {
  examTitle: 'Tryout TIU SKD CPNS — Kecukupan Data',
  durationMinutes: 50,
  maxViolationsBeforeLock: 3,
  allowPinUnlock: true,
  showExplanationAfterSubmit: true,
  isExamOpen: true,
  globalLock: false
};

export default function App() {
  const [route, setRoute] = useState<ActiveRoute>('student');
  const [config, setConfig] = useState<ExamConfig>(DEFAULT_CONFIG);
  const [totalQuestions, setTotalQuestions] = useState(50);
  const [scoreboard, setScoreboard] = useState<ScoreboardEntry[]>([]);

  const [studentSession, setStudentSession] = useState<StudentSessionPublic | null>(null);
  const [studentToken, setStudentToken] = useState<string | null>(null);
  const [questions, setQuestions] = useState<QuestionPublic[]>([]);
  const [startLoading, setStartLoading] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const loadExamInfo = useCallback(async () => {
    try {
      const res = await fetch('/api/exam/info');
      if (!res.ok) return;
      const data = await res.json();
      if (data.config) setConfig(data.config);
      if (typeof data.totalQuestions === 'number') setTotalQuestions(data.totalQuestions);
      if (Array.isArray(data.scoreboard)) setScoreboard(data.scoreboard);
    } catch {
      // ignore initial fetch error
    }
  }, []);

  useEffect(() => {
    loadExamInfo();
  }, [loadExamInfo]);

  const handleStartExam = async (payload: {
    studentName: string;
    studentClass: string;
    studentNis: string;
  }) => {
    setStartError(null);
    setStartLoading(true);
    try {
      const res = await fetch('/api/sessions/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        setStartError(data.error ?? 'Gagal memulai ujian.');
        return;
      }
      setStudentSession(data.session);
      setStudentToken(data.sessionToken);
      setQuestions(data.questions ?? []);
      if (data.config) setConfig(data.config);

      // Attempt fullscreen gently when starting exam
      if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    } catch {
      setStartError('Tidak dapat terhubung ke server ujian.');
    } finally {
      setStartLoading(false);
    }
  };

  const isExamInProgress =
    route === 'student' && studentSession !== null && studentSession.status === 'active';

  // When a student is actively taking the exam, render distraction-free CBT workspace without top navigation
  if (isExamInProgress && studentSession && studentToken) {
    return (
      <StudentExam
        session={studentSession}
        sessionToken={studentToken}
        questions={questions}
        config={config}
        onSessionChange={setStudentSession}
        onConfigChange={setConfig}
        onSubmitted={(finalSession) => {
          setStudentSession(finalSession);
          loadExamInfo();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Three-Zone Top Bar Contract */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-4 sm:px-6">
          <button
            type="button"
            onClick={() => setRoute('student')}
            className="text-left text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            CAT Kecukupan Data
          </button>

          <nav className="flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setRoute('student')}
              className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                route === 'student'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Ujian Siswa
            </button>
            <button
              type="button"
              onClick={() => {
                loadExamInfo();
                setRoute('scoreboard');
              }}
              className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                route === 'scoreboard'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Hasil Real-Time
            </button>
            <button
              type="button"
              onClick={() => setRoute('teacher')}
              className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                route === 'teacher'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Dashboard Guru
            </button>
          </nav>

          <div className="hidden shrink-0 sm:block">
            <button
              type="button"
              onClick={() => setRoute(route === 'teacher' ? 'student' : 'teacher')}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {route === 'teacher' ? 'Ruang Ujian' : 'Panel Pengawas'}
            </button>
          </div>
        </div>
      </header>

      <main>
        {route === 'student' && studentSession && studentSession.status === 'submitted' && studentToken ? (
          <StudentResult
            session={studentSession}
            sessionToken={studentToken}
            onBackToHome={() => {
              setStudentSession(null);
              setStudentToken(null);
              setQuestions([]);
              loadExamInfo();
            }}
            onViewScoreboard={() => {
              loadExamInfo();
              setRoute('scoreboard');
            }}
          />
        ) : route === 'student' ? (
          <StudentLobby
            config={config}
            totalQuestions={totalQuestions}
            onStartExam={handleStartExam}
            loading={startLoading}
            error={startError}
          />
        ) : route === 'scoreboard' ? (
          <LiveScoreboard initialEntries={scoreboard} examTitle={config.examTitle} />
        ) : (
          <TeacherDashboard onConfigSynced={setConfig} />
        )}
      </main>
    </div>
  );
}
