import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import path from 'node:path';
import { SEED_QUESTIONS } from './seedQuestions.ts';
import type { ExamConfig, OptionKey, QuestionPublic, QuestionWithKey, StudentSessionPublic, ViolationLog } from '../src/types.ts';

const DB_PATH = path.resolve(process.cwd(), 'cbt_exam.db');

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question_number INTEGER NOT NULL UNIQUE,
      prompt TEXT NOT NULL,
      statement_1 TEXT NOT NULL,
      statement_2 TEXT NOT NULL,
      option_a TEXT NOT NULL,
      option_b TEXT NOT NULL,
      option_c TEXT NOT NULL,
      option_d TEXT NOT NULL,
      option_e TEXT NOT NULL,
      correct_answer TEXT NOT NULL CHECK(correct_answer IN ('A','B','C','D','E')),
      explanation TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      session_token_hash TEXT NOT NULL,
      student_name TEXT NOT NULL,
      student_class TEXT NOT NULL,
      student_nis TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','submitted')),
      is_locked INTEGER NOT NULL DEFAULT 0,
      lock_reason TEXT,
      violation_count INTEGER NOT NULL DEFAULT 0,
      correct_count INTEGER NOT NULL DEFAULT 0,
      score INTEGER NOT NULL DEFAULT 0,
      tiu_points INTEGER NOT NULL DEFAULT 0,
      started_at INTEGER NOT NULL,
      ends_at INTEGER NOT NULL,
      submitted_at INTEGER,
      last_activity_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS answers (
      session_id TEXT NOT NULL,
      question_id INTEGER NOT NULL,
      selected_option TEXT NOT NULL CHECK(selected_option IN ('A','B','C','D','E')),
      is_correct INTEGER NOT NULL DEFAULT 0,
      answered_at INTEGER NOT NULL,
      PRIMARY KEY (session_id, question_id),
      FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS violations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
    );
  `);

  const randomUnlockPin = String(crypto.randomInt(100000, 999999));

  const defaultSettings: Array<[string, string]> = [
    ['exam_title', 'Tryout TIU SKD CPNS — Kecukupan Data'],
    ['duration_minutes', '50'],
    ['max_violations_before_lock', '3'],
    ['allow_pin_unlock', '1'],
    ['unlock_pin', randomUnlockPin],
    ['show_explanation_after_submit', '1'],
    ['is_exam_open', '1'],
    ['global_lock', '0']
  ];

  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of defaultSettings) {
    insertSetting.run(k, v);
  }

  const questionCountRow = db.prepare('SELECT COUNT(*) as cnt FROM questions').get() as { cnt: number };
  if (questionCountRow.cnt === 0) {
    const insertQ = db.prepare(`
      INSERT INTO questions (
        question_number, prompt, statement_1, statement_2,
        option_a, option_b, option_c, option_d, option_e,
        correct_answer, explanation
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertMany = db.transaction(() => {
      for (const q of SEED_QUESTIONS) {
        insertQ.run(
          q.questionNumber,
          q.prompt,
          q.statement1,
          q.statement2,
          q.optionA,
          q.optionB,
          q.optionC,
          q.optionD,
          q.optionE,
          q.correctAnswer,
          q.explanation
        );
      }
    });
    insertMany();
  }
}

export function getSetting(key: string): string | null {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function setSetting(key: string, value: string): void {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}

export function getExamConfig(): ExamConfig {
  return {
    examTitle: getSetting('exam_title') ?? 'Tryout TIU SKD CPNS — Kecukupan Data',
    durationMinutes: Math.max(1, Number(getSetting('duration_minutes') ?? '50')),
    maxViolationsBeforeLock: Math.max(1, Number(getSetting('max_violations_before_lock') ?? '3')),
    allowPinUnlock: (getSetting('allow_pin_unlock') ?? '1') === '1',
    showExplanationAfterSubmit: (getSetting('show_explanation_after_submit') ?? '1') === '1',
    isExamOpen: (getSetting('is_exam_open') ?? '1') === '1',
    globalLock: (getSetting('global_lock') ?? '0') === '1'
  };
}

export function getPublicQuestions(): QuestionPublic[] {
  const rows = db.prepare(`
    SELECT id, question_number, prompt, statement_1, statement_2,
           option_a, option_b, option_c, option_d, option_e
    FROM questions
    ORDER BY question_number ASC
  `).all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: Number(r.id),
    questionNumber: Number(r.question_number),
    prompt: String(r.prompt),
    statement1: String(r.statement_1),
    statement2: String(r.statement_2),
    optionA: String(r.option_a),
    optionB: String(r.option_b),
    optionC: String(r.option_c),
    optionD: String(r.option_d),
    optionE: String(r.option_e)
  }));
}

export function getQuestionsWithKeys(): QuestionWithKey[] {
  const rows = db.prepare(`
    SELECT id, question_number, prompt, statement_1, statement_2,
           option_a, option_b, option_c, option_d, option_e,
           correct_answer, explanation
    FROM questions
    ORDER BY question_number ASC
  `).all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: Number(r.id),
    questionNumber: Number(r.question_number),
    prompt: String(r.prompt),
    statement1: String(r.statement_1),
    statement2: String(r.statement_2),
    optionA: String(r.option_a),
    optionB: String(r.option_b),
    optionC: String(r.option_c),
    optionD: String(r.option_d),
    optionE: String(r.option_e),
    correctAnswer: String(r.correct_answer) as OptionKey,
    explanation: String(r.explanation)
  }));
}

export function getTotalQuestionsCount(): number {
  const row = db.prepare('SELECT COUNT(*) as cnt FROM questions').get() as { cnt: number };
  return row.cnt;
}

export function getSessionAnswersMap(sessionId: string): Record<number, OptionKey> {
  const rows = db.prepare('SELECT question_id, selected_option FROM answers WHERE session_id = ?').all(sessionId) as Array<{
    question_id: number;
    selected_option: OptionKey;
  }>;
  const map: Record<number, OptionKey> = {};
  for (const r of rows) {
    map[r.question_id] = r.selected_option;
  }
  return map;
}

export function getSessionPublic(sessionId: string): StudentSessionPublic | null {
  const row = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as Record<string, unknown> | undefined;
  if (!row) return null;

  const answers = getSessionAnswersMap(sessionId);
  const totalQuestions = getTotalQuestionsCount();

  return {
    id: String(row.id),
    studentName: String(row.student_name),
    studentClass: String(row.student_class),
    studentNis: String(row.student_nis),
    status: String(row.status) as 'active' | 'submitted',
    isLocked: Number(row.is_locked) === 1,
    lockReason: row.lock_reason ? String(row.lock_reason) : null,
    violationCount: Number(row.violation_count),
    answeredCount: Object.keys(answers).length,
    totalQuestions,
    correctCount: Number(row.correct_count),
    score: Number(row.score),
    tiuPoints: Number(row.tiu_points),
    startedAt: Number(row.started_at),
    endsAt: Number(row.ends_at),
    submittedAt: row.submitted_at ? Number(row.submitted_at) : null,
    lastActivityAt: Number(row.last_activity_at),
    answers
  };
}

export function getAllSessionsPublic(): StudentSessionPublic[] {
  const rows = db.prepare('SELECT id FROM sessions ORDER BY started_at DESC').all() as Array<{ id: string }>;
  const list: StudentSessionPublic[] = [];
  for (const r of rows) {
    const s = getSessionPublic(r.id);
    if (s) list.push(s);
  }
  return list;
}

export function getRecentViolations(limit = 50): ViolationLog[] {
  const rows = db.prepare(`
    SELECT v.id, v.session_id, s.student_name, s.student_class, v.event_type, v.details, v.created_at
    FROM violations v
    JOIN sessions s ON s.id = v.session_id
    ORDER BY v.created_at DESC
    LIMIT ?
  `).all(limit) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: Number(r.id),
    sessionId: String(r.session_id),
    studentName: String(r.student_name),
    studentClass: String(r.student_class),
    eventType: String(r.event_type),
    details: String(r.details),
    createdAt: Number(r.created_at)
  }));
}

export function recalculateSessionScore(sessionId: string): StudentSessionPublic | null {
  const totalQuestions = Math.max(1, getTotalQuestionsCount());
  const correctRow = db.prepare('SELECT COUNT(*) as cnt FROM answers WHERE session_id = ? AND is_correct = 1').get(sessionId) as { cnt: number };
  const correctCount = correctRow.cnt;
  const score = Math.round((correctCount / totalQuestions) * 100);
  const tiuPoints = correctCount * 5;

  db.prepare(`
    UPDATE sessions
    SET correct_count = ?, score = ?, tiu_points = ?, last_activity_at = ?
    WHERE id = ?
  `).run(correctCount, score, tiuPoints, Date.now(), sessionId);

  return getSessionPublic(sessionId);
}
