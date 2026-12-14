import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import {
  db,
  getAllSessionsPublic,
  getExamConfig,
  getPublicQuestions,
  getQuestionsWithKeys,
  getRecentViolations,
  getSessionPublic,
  getSetting,
  getTotalQuestionsCount,
  initDatabase,
  recalculateSessionScore,
  setSetting
} from './server/db.ts';
import type { OptionKey, StudentSessionPublic, ViolationLog } from './src/types.ts';

initDatabase();

const PORT = Number(process.env.PORT || 3000);
const SIGNING_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface TokenPayload {
  role: 'teacher';
  iat: number;
  exp: number;
}

function createTeacherToken(): string {
  const payload: TokenPayload = {
    role: 'teacher',
    iat: Date.now(),
    exp: Date.now() + 12 * 60 * 60 * 1000
  };
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyTeacherToken(token: string | undefined | null): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [data, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SIGNING_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as TokenPayload;
    return parsed.role === 'teacher' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyStoredPasscode(passcode: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(passcode, salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function verifyEnvPasscode(passcode: string, envPasscode: string): boolean {
  const a = crypto.createHash('sha256').update(passcode).digest();
  const b = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(a, b);
}

function verifyStudentSession(sessionId: string, bearerToken: string | undefined): boolean {
  if (!bearerToken) return false;
  const row = db.prepare('SELECT session_token_hash FROM sessions WHERE id = ?').get(sessionId) as
    | { session_token_hash: string }
    | undefined;
  if (!row) return false;
  const incomingHash = Buffer.from(hashToken(bearerToken), 'hex');
  const storedHash = Buffer.from(row.session_token_hash, 'hex');
  if (incomingHash.length !== storedHash.length) return false;
  return crypto.timingSafeEqual(incomingHash, storedHash);
}

function extractBearer(req: express.Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return undefined;
  return authHeader.slice('Bearer '.length).trim();
}

const teacherClients = new Set<WebSocket>();
const studentClients = new Map<string, Set<WebSocket>>();
const scoreboardClients = new Set<WebSocket>();

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToTeachers(payload: unknown): void {
  for (const client of teacherClients) {
    sendJson(client, payload);
  }
}

function broadcastScoreboard(scoreboard: ReturnType<typeof buildPublicScoreboard>): void {
  for (const client of scoreboardClients) {
    sendJson(client, { type: 'scoreboard:updated', scoreboard });
  }
}

function sendToStudent(sessionId: string, payload: unknown): void {
  const sockets = studentClients.get(sessionId);
  if (!sockets) return;
  for (const client of sockets) {
    sendJson(client, payload);
  }
}

function broadcastToAllStudents(payload: unknown): void {
  for (const sockets of studentClients.values()) {
    for (const client of sockets) {
      sendJson(client, payload);
    }
  }
}

function buildPublicScoreboard(): Array<{
  id: string;
  studentName: string;
  studentClass: string;
  status: 'active' | 'submitted';
  score: number;
  correctCount: number;
  totalQuestions: number;
  tiuPoints: number;
  submittedAt: number | null;
}> {
  const rows = db
    .prepare(
      `SELECT id, student_name, student_class, status, score, correct_count, tiu_points, submitted_at
       FROM sessions
       WHERE status = 'submitted'
       ORDER BY score DESC, submitted_at ASC`
    )
    .all() as Array<Record<string, unknown>>;
  const totalQuestions = getTotalQuestionsCount();
  return rows.map((r) => ({
    id: String(r.id),
    studentName: String(r.student_name),
    studentClass: String(r.student_class),
    status: 'submitted' as const,
    score: Number(r.score),
    correctCount: Number(r.correct_count),
    totalQuestions,
    tiuPoints: Number(r.tiu_points),
    submittedAt: r.submitted_at ? Number(r.submitted_at) : null
  }));
}

function finalizeExpiredSessions(): void {
  const now = Date.now();
  const expired = db
    .prepare(`SELECT id FROM sessions WHERE status = 'active' AND ends_at <= ?`)
    .all(now) as Array<{ id: string }>;

  for (const row of expired) {
    db.prepare(`UPDATE sessions SET status = 'submitted', submitted_at = ?, last_activity_at = ? WHERE id = ?`).run(
      now,
      now,
      row.id
    );
    const updated = recalculateSessionScore(row.id);
    if (updated) {
      sendToStudent(row.id, { type: 'session:submitted', session: updated });
      broadcastToTeachers({ type: 'session:updated', session: updated });
      broadcastScoreboard(buildPublicScoreboard());
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Public exam config & overview
  app.get('/api/exam/info', (_req, res) => {
    const config = getExamConfig();
    const totalQuestions = getTotalQuestionsCount();
    const scoreboard = buildPublicScoreboard();
    res.json({ config, totalQuestions, scoreboard });
  });

  // Start a new student exam session
  app.post('/api/sessions/start', (req, res) => {
    const config = getExamConfig();
    if (!config.isExamOpen) {
      res.status(403).json({ error: 'Ujian saat ini sedang ditutup oleh pengawas.' });
      return;
    }

    const studentName = String(req.body?.studentName ?? '').trim();
    const studentClass = String(req.body?.studentClass ?? '').trim();
    const studentNis = String(req.body?.studentNis ?? '').trim();

    if (studentName.length < 2 || studentClass.length < 1 || studentNis.length < 2) {
      res.status(400).json({ error: 'Nama lengkap, kelas/instansi, dan nomor peserta wajib diisi.' });
      return;
    }

    if (studentName.length > 80 || studentClass.length > 60 || studentNis.length > 40) {
      res.status(400).json({ error: 'Panjang input melebihi batas yang diizinkan.' });
      return;
    }

    const sessionId = crypto.randomUUID();
    const sessionToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = hashToken(sessionToken);
    const now = Date.now();
    const endsAt = now + config.durationMinutes * 60 * 1000;
    const isLocked = config.globalLock ? 1 : 0;
    const lockReason = config.globalLock ? 'Layar ujian sedang dikunci serentak oleh pengawas.' : null;

    db.prepare(`
      INSERT INTO sessions (
        id, session_token_hash, student_name, student_class, student_nis,
        status, is_locked, lock_reason, violation_count, correct_count, score, tiu_points,
        started_at, ends_at, last_activity_at
      ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, 0, 0, 0, 0, ?, ?, ?)
    `).run(sessionId, tokenHash, studentName, studentClass, studentNis, isLocked, lockReason, now, endsAt, now);

    const session = getSessionPublic(sessionId);
    const questions = getPublicQuestions();

    if (session) {
      broadcastToTeachers({ type: 'session:created', session });
    }

    res.status(201).json({
      session,
      sessionToken,
      questions,
      config
    });
  });

  // Fetch active student session state (requires student Bearer token)
  app.get('/api/sessions/:id', (req, res) => {
    const sessionId = req.params.id;
    const token = extractBearer(req);
    if (!verifyStudentSession(sessionId, token)) {
      res.status(401).json({ error: 'Sesi tidak valid.' });
      return;
    }
    finalizeExpiredSessions();
    const session = getSessionPublic(sessionId);
    if (!session) {
      res.status(404).json({ error: 'Sesi tidak ditemukan.' });
      return;
    }
    const config = getExamConfig();
    const questions = getPublicQuestions();

    // Do not leak live score before submission
    const safeSession: StudentSessionPublic =
      session.status === 'active'
        ? { ...session, correctCount: 0, score: 0, tiuPoints: 0 }
        : session;

    res.json({ session: safeSession, questions, config });
  });

  // Record or update a student answer + real-time auto-grade on server
  app.post('/api/sessions/:id/answer', (req, res) => {
    const sessionId = req.params.id;
    const token = extractBearer(req);
    if (!verifyStudentSession(sessionId, token)) {
      res.status(401).json({ error: 'Sesi tidak valid.' });
      return;
    }

    finalizeExpiredSessions();
    const current = getSessionPublic(sessionId);
    if (!current) {
      res.status(404).json({ error: 'Sesi tidak ditemukan.' });
      return;
    }
    if (current.status === 'submitted') {
      res.status(409).json({ error: 'Ujian sudah dikumpulkan.' });
      return;
    }
    if (current.isLocked) {
      res.status(423).json({ error: 'Layar ujian sedang dikunci.' });
      return;
    }

    const questionId = Number(req.body?.questionId);
    const selectedOption = String(req.body?.selectedOption ?? '').toUpperCase() as OptionKey;
    if (!Number.isInteger(questionId) || !['A', 'B', 'C', 'D', 'E'].includes(selectedOption)) {
      res.status(400).json({ error: 'Pilihan jawaban tidak valid.' });
      return;
    }

    const questionRow = db
      .prepare('SELECT id, correct_answer FROM questions WHERE id = ?')
      .get(questionId) as { id: number; correct_answer: OptionKey } | undefined;
    if (!questionRow) {
      res.status(404).json({ error: 'Soal tidak ditemukan.' });
      return;
    }

    const isCorrect = selectedOption === questionRow.correct_answer ? 1 : 0;
    const now = Date.now();

    db.prepare(`
      INSERT INTO answers (session_id, question_id, selected_option, is_correct, answered_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(session_id, question_id)
      DO UPDATE SET selected_option = excluded.selected_option,
                    is_correct = excluded.is_correct,
                    answered_at = excluded.answered_at
    `).run(sessionId, questionId, selectedOption, isCorrect, now);

    const updated = recalculateSessionScore(sessionId);
    if (updated) {
      broadcastToTeachers({ type: 'session:updated', session: updated });
    }

    res.json({
      ok: true,
      answeredCount: updated?.answeredCount ?? 0,
      answers: updated?.answers ?? {}
    });
  });

  // Record anti-cheat violation (tab switch, window blur, fullscreen exit, blocked shortcut)
  app.post('/api/sessions/:id/violation', (req, res) => {
    const sessionId = req.params.id;
    const token = extractBearer(req);
    if (!verifyStudentSession(sessionId, token)) {
      res.status(401).json({ error: 'Sesi tidak valid.' });
      return;
    }

    const current = getSessionPublic(sessionId);
    if (!current || current.status === 'submitted') {
      res.json({ ok: true, isLocked: current?.isLocked ?? false, violationCount: current?.violationCount ?? 0 });
      return;
    }

    const eventType = String(req.body?.eventType ?? 'tab_switch').slice(0, 40);
    const details = String(req.body?.details ?? 'Terdeteksi meninggalkan jendela ujian').slice(0, 200);
    const now = Date.now();

    // Prevent duplicate blur+visibility events within 1200ms
    const recentDup = db
      .prepare('SELECT created_at FROM violations WHERE session_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(sessionId) as { created_at: number } | undefined;

    if (recentDup && now - recentDup.created_at < 1200 && eventType !== 'shortcut_blocked') {
      res.json({
        ok: true,
        deduped: true,
        isLocked: current.isLocked,
        lockReason: current.lockReason,
        violationCount: current.violationCount
      });
      return;
    }

    const insertRes = db
      .prepare('INSERT INTO violations (session_id, event_type, details, created_at) VALUES (?, ?, ?, ?)')
      .run(sessionId, eventType, details, now);

    const countIncrement = eventType === 'shortcut_blocked' ? 0 : 1;
    const nextViolationCount = current.violationCount + countIncrement;
    const config = getExamConfig();

    let shouldLock = current.isLocked;
    let lockReason = current.lockReason;
    if (!shouldLock && countIncrement > 0 && nextViolationCount >= config.maxViolationsBeforeLock) {
      shouldLock = true;
      lockReason = `Otomatis dikunci: keluar tab / fokus ujian ${nextViolationCount} kali (batas maksimal ${config.maxViolationsBeforeLock}x).`;
    }

    db.prepare(`
      UPDATE sessions
      SET violation_count = ?, is_locked = ?, lock_reason = ?, last_activity_at = ?
      WHERE id = ?
    `).run(nextViolationCount, shouldLock ? 1 : 0, lockReason, now, sessionId);

    const updated = getSessionPublic(sessionId);
    const logItem: ViolationLog = {
      id: Number(insertRes.lastInsertRowid),
      sessionId,
      studentName: current.studentName,
      studentClass: current.studentClass,
      eventType,
      details,
      createdAt: now
    };

    broadcastToTeachers({ type: 'violation:logged', violation: logItem });
    if (updated) {
      broadcastToTeachers({ type: 'session:updated', session: updated });
      if (shouldLock && !current.isLocked) {
        sendToStudent(sessionId, {
          type: 'session:locked',
          lockReason: updated.lockReason,
          violationCount: updated.violationCount
        });
      }
    }

    res.json({
      ok: true,
      isLocked: shouldLock,
      lockReason,
      violationCount: nextViolationCount
    });
  });

  // Student unlocks screen using Teacher's 6-digit Unlock PIN
  app.post('/api/sessions/:id/unlock-pin', (req, res) => {
    const sessionId = req.params.id;
    const token = extractBearer(req);
    if (!verifyStudentSession(sessionId, token)) {
      res.status(401).json({ error: 'Sesi tidak valid.' });
      return;
    }

    const config = getExamConfig();
    if (!config.allowPinUnlock) {
      res.status(403).json({ error: 'Buka kunci dengan PIN dinonaktifkan. Hubungi pengawas.' });
      return;
    }
    if (config.globalLock) {
      res.status(403).json({ error: 'Kunci layar serentak sedang aktif. Tunggu pengawas membuka kunci.' });
      return;
    }

    const pin = String(req.body?.pin ?? '').trim();
    const storedPin = getSetting('unlock_pin') ?? '';
    const a = crypto.createHash('sha256').update(pin).digest();
    const b = crypto.createHash('sha256').update(storedPin).digest();
    if (!pin || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ error: 'PIN buka kunci salah.' });
      return;
    }

    const now = Date.now();
    db.prepare(`
      UPDATE sessions
      SET is_locked = 0, lock_reason = NULL, last_activity_at = ?
      WHERE id = ?
    `).run(now, sessionId);

    const updated = getSessionPublic(sessionId);
    if (updated) {
      broadcastToTeachers({ type: 'session:updated', session: updated });
      sendToStudent(sessionId, { type: 'session:unlocked', session: updated });
    }

    res.json({ ok: true, session: updated });
  });

  // Submit student exam and return auto-graded score + review
  app.post('/api/sessions/:id/submit', (req, res) => {
    const sessionId = req.params.id;
    const token = extractBearer(req);
    if (!verifyStudentSession(sessionId, token)) {
      res.status(401).json({ error: 'Sesi tidak valid.' });
      return;
    }

    const current = getSessionPublic(sessionId);
    if (!current) {
      res.status(404).json({ error: 'Sesi tidak ditemukan.' });
      return;
    }

    if (current.isLocked && Date.now() < current.endsAt) {
      res.status(423).json({ error: 'Layar ujian sedang dikunci. Minta pengawas membuka kunci terlebih dahulu.' });
      return;
    }

    if (current.status !== 'submitted') {
      const now = Date.now();
      db.prepare(`UPDATE sessions SET status = 'submitted', submitted_at = ?, last_activity_at = ? WHERE id = ?`).run(
        now,
        now,
        sessionId
      );
    }

    const updated = recalculateSessionScore(sessionId);
    if (updated) {
      broadcastToTeachers({ type: 'session:updated', session: updated });
      broadcastScoreboard(buildPublicScoreboard());
    }

    res.json({ session: updated });
  });

  // Get graded question review after submission
  app.get('/api/sessions/:id/review', (req, res) => {
    const sessionId = req.params.id;
    const token = extractBearer(req);
    if (!verifyStudentSession(sessionId, token)) {
      res.status(401).json({ error: 'Sesi tidak valid.' });
      return;
    }

    const session = getSessionPublic(sessionId);
    if (!session) {
      res.status(404).json({ error: 'Sesi tidak ditemukan.' });
      return;
    }
    if (session.status !== 'submitted') {
      res.status(403).json({ error: 'Pembahasan hanya tersedia setelah ujian selesai dikumpulkan.' });
      return;
    }

    const config = getExamConfig();
    if (!config.showExplanationAfterSubmit) {
      res.json({ session, showExplanation: false, review: [] });
      return;
    }

    const questions = getQuestionsWithKeys();
    const review = questions.map((q) => {
      const studentAnswer = session.answers[q.id] ?? null;
      return {
        ...q,
        studentAnswer,
        isCorrect: studentAnswer === q.correctAnswer
      };
    });

    res.json({ session, showExplanation: true, review });
  });

  // ==================== TEACHER AUTH & DASHBOARD API ====================

  app.get('/api/teacher/auth-status', (_req, res) => {
    const envPasscode = (process.env.TEACHER_PASSCODE ?? '').trim();
    const storedHash = getSetting('teacher_passcode_hash');
    res.json({
      configured: Boolean(envPasscode) || Boolean(storedHash),
      envOverride: Boolean(envPasscode)
    });
  });

  app.post('/api/teacher/setup', (req, res) => {
    const envPasscode = (process.env.TEACHER_PASSCODE ?? '').trim();
    const storedHash = getSetting('teacher_passcode_hash');
    if (envPasscode || storedHash) {
      res.status(409).json({ error: 'Passcode guru sudah dikonfigurasi. Silakan masuk.' });
      return;
    }

    const passcode = String(req.body?.passcode ?? '').trim();
    if (passcode.length < 4 || passcode.length > 64) {
      res.status(400).json({ error: 'Passcode harus terdiri dari 4 hingga 64 karakter.' });
      return;
    }

    setSetting('teacher_passcode_hash', hashPasscode(passcode));
    const token = createTeacherToken();
    res.json({ token });
  });

  app.post('/api/teacher/login', (req, res) => {
    const passcode = String(req.body?.passcode ?? '').trim();
    const envPasscode = (process.env.TEACHER_PASSCODE ?? '').trim();
    const storedHash = getSetting('teacher_passcode_hash');

    if (!envPasscode && !storedHash) {
      res.status(400).json({ error: 'Passcode guru belum dibuat.' });
      return;
    }

    let valid = false;
    if (envPasscode) {
      valid = verifyEnvPasscode(passcode, envPasscode);
    } else if (storedHash) {
      valid = verifyStoredPasscode(passcode, storedHash);
    }

    if (!valid) {
      res.status(401).json({ error: 'Passcode guru salah.' });
      return;
    }

    res.json({ token: createTeacherToken() });
  });

  const requireTeacherAuth: express.RequestHandler = (req, res, next) => {
    const token = extractBearer(req);
    if (!verifyTeacherToken(token)) {
      res.status(401).json({ error: 'Akses guru memerlukan otentikasi.' });
      return;
    }
    next();
  };

  app.get('/api/teacher/state', requireTeacherAuth, (_req, res) => {
    finalizeExpiredSessions();
    res.json({
      sessions: getAllSessionsPublic(),
      violations: getRecentViolations(80),
      config: getExamConfig(),
      unlockPin: getSetting('unlock_pin') ?? '',
      questions: getQuestionsWithKeys()
    });
  });

  app.put('/api/teacher/config', requireTeacherAuth, (req, res) => {
    const body = req.body ?? {};
    if (typeof body.examTitle === 'string' && body.examTitle.trim().length >= 3) {
      setSetting('exam_title', body.examTitle.trim().slice(0, 120));
    }
    if (body.durationMinutes !== undefined) {
      const dur = Math.min(300, Math.max(1, Math.round(Number(body.durationMinutes))));
      if (Number.isFinite(dur)) setSetting('duration_minutes', String(dur));
    }
    if (body.maxViolationsBeforeLock !== undefined) {
      const maxV = Math.min(20, Math.max(1, Math.round(Number(body.maxViolationsBeforeLock))));
      if (Number.isFinite(maxV)) setSetting('max_violations_before_lock', String(maxV));
    }
    if (typeof body.allowPinUnlock === 'boolean') {
      setSetting('allow_pin_unlock', body.allowPinUnlock ? '1' : '0');
    }
    if (typeof body.showExplanationAfterSubmit === 'boolean') {
      setSetting('show_explanation_after_submit', body.showExplanationAfterSubmit ? '1' : '0');
    }
    if (typeof body.isExamOpen === 'boolean') {
      setSetting('is_exam_open', body.isExamOpen ? '1' : '0');
    }
    if (typeof body.unlockPin === 'string' && /^\d{4,8}$/.test(body.unlockPin.trim())) {
      setSetting('unlock_pin', body.unlockPin.trim());
    }

    const config = getExamConfig();
    broadcastToTeachers({
      type: 'config:updated',
      config,
      unlockPin: getSetting('unlock_pin') ?? ''
    });
    broadcastToAllStudents({ type: 'config:updated', config });

    res.json({ config, unlockPin: getSetting('unlock_pin') ?? '' });
  });

  app.post('/api/teacher/sessions/:id/lock', requireTeacherAuth, (req, res) => {
    const sessionId = req.params.id;
    const reason = String(req.body?.reason ?? 'Layar dikunci oleh Pengawas/Guru.').slice(0, 200);
    const now = Date.now();
    const existing = getSessionPublic(sessionId);
    if (!existing) {
      res.status(404).json({ error: 'Sesi siswa tidak ditemukan.' });
      return;
    }

    db.prepare('UPDATE sessions SET is_locked = 1, lock_reason = ?, last_activity_at = ? WHERE id = ?').run(
      reason,
      now,
      sessionId
    );
    const insertRes = db
      .prepare('INSERT INTO violations (session_id, event_type, details, created_at) VALUES (?, ?, ?, ?)')
      .run(sessionId, 'manual_lock', reason, now);

    const updated = getSessionPublic(sessionId);
    const logItem: ViolationLog = {
      id: Number(insertRes.lastInsertRowid),
      sessionId,
      studentName: existing.studentName,
      studentClass: existing.studentClass,
      eventType: 'manual_lock',
      details: reason,
      createdAt: now
    };

    if (updated) {
      sendToStudent(sessionId, {
        type: 'session:locked',
        lockReason: updated.lockReason,
        violationCount: updated.violationCount
      });
      broadcastToTeachers({ type: 'session:updated', session: updated });
      broadcastToTeachers({ type: 'violation:logged', violation: logItem });
    }
    res.json({ session: updated });
  });

  app.post('/api/teacher/sessions/:id/unlock', requireTeacherAuth, (req, res) => {
    const sessionId = req.params.id;
    const resetViolations = Boolean(req.body?.resetViolations);
    const now = Date.now();
    const existing = getSessionPublic(sessionId);
    if (!existing) {
      res.status(404).json({ error: 'Sesi siswa tidak ditemukan.' });
      return;
    }

    if (resetViolations) {
      db.prepare('UPDATE sessions SET is_locked = 0, lock_reason = NULL, violation_count = 0, last_activity_at = ? WHERE id = ?').run(
        now,
        sessionId
      );
    } else {
      db.prepare('UPDATE sessions SET is_locked = 0, lock_reason = NULL, last_activity_at = ? WHERE id = ?').run(
        now,
        sessionId
      );
    }

    const updated = getSessionPublic(sessionId);
    if (updated) {
      sendToStudent(sessionId, { type: 'session:unlocked', session: updated });
      broadcastToTeachers({ type: 'session:updated', session: updated });
    }
    res.json({ session: updated });
  });

  app.post('/api/teacher/sessions/:id/force-submit', requireTeacherAuth, (req, res) => {
    const sessionId = req.params.id;
    const now = Date.now();
    const existing = getSessionPublic(sessionId);
    if (!existing) {
      res.status(404).json({ error: 'Sesi siswa tidak ditemukan.' });
      return;
    }

    db.prepare(`UPDATE sessions SET status = 'submitted', is_locked = 0, lock_reason = NULL, submitted_at = ?, last_activity_at = ? WHERE id = ?`).run(
      now,
      now,
      sessionId
    );
    const updated = recalculateSessionScore(sessionId);
    if (updated) {
      sendToStudent(sessionId, { type: 'session:submitted', session: updated });
      broadcastToTeachers({ type: 'session:updated', session: updated });
      broadcastScoreboard(buildPublicScoreboard());
    }
    res.json({ session: updated });
  });

  app.post('/api/teacher/lock-all', requireTeacherAuth, (_req, res) => {
    const now = Date.now();
    const reason = 'Layar dikunci serentak oleh Pengawas/Guru.';
    setSetting('global_lock', '1');
    db.prepare(`UPDATE sessions SET is_locked = 1, lock_reason = ?, last_activity_at = ? WHERE status = 'active'`).run(
      reason,
      now
    );

    const sessions = getAllSessionsPublic();
    const config = getExamConfig();
    for (const s of sessions) {
      if (s.status === 'active') {
        sendToStudent(s.id, { type: 'session:locked', lockReason: reason, violationCount: s.violationCount });
      }
    }
    broadcastToAllStudents({ type: 'config:updated', config });
    broadcastToTeachers({
      type: 'config:updated',
      config,
      unlockPin: getSetting('unlock_pin') ?? ''
    });
    broadcastToTeachers({ type: 'sessions:bulk', sessions });

    res.json({ sessions, config });
  });

  app.post('/api/teacher/unlock-all', requireTeacherAuth, (_req, res) => {
    const now = Date.now();
    setSetting('global_lock', '0');
    db.prepare(`UPDATE sessions SET is_locked = 0, lock_reason = NULL, last_activity_at = ? WHERE status = 'active'`).run(
      now
    );

    const sessions = getAllSessionsPublic();
    const config = getExamConfig();
    for (const s of sessions) {
      if (s.status === 'active') {
        sendToStudent(s.id, { type: 'session:unlocked', session: s });
      }
    }
    broadcastToAllStudents({ type: 'config:updated', config });
    broadcastToTeachers({
      type: 'config:updated',
      config,
      unlockPin: getSetting('unlock_pin') ?? ''
    });
    broadcastToTeachers({ type: 'sessions:bulk', sessions });

    res.json({ sessions, config });
  });

  app.delete('/api/teacher/sessions/:id', requireTeacherAuth, (req, res) => {
    const sessionId = req.params.id;
    db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
    broadcastToTeachers({ type: 'session:deleted', sessionId });
    broadcastScoreboard(buildPublicScoreboard());
    res.json({ ok: true });
  });

  app.post('/api/teacher/sessions/clear-all', requireTeacherAuth, (_req, res) => {
    db.prepare('DELETE FROM violations').run();
    db.prepare('DELETE FROM answers').run();
    db.prepare('DELETE FROM sessions').run();
    broadcastToTeachers({ type: 'sessions:bulk', sessions: [], violations: [] });
    broadcastScoreboard([]);
    res.json({ ok: true });
  });

  app.put('/api/teacher/questions/:id', requireTeacherAuth, (req, res) => {
    const qId = Number(req.params.id);
    const { prompt, statement1, statement2, correctAnswer, explanation } = req.body ?? {};
    if (!Number.isInteger(qId) || !['A', 'B', 'C', 'D', 'E'].includes(String(correctAnswer))) {
      res.status(400).json({ error: 'Data soal tidak valid.' });
      return;
    }

    db.prepare(`
      UPDATE questions
      SET prompt = ?, statement_1 = ?, statement_2 = ?, correct_answer = ?, explanation = ?
      WHERE id = ?
    `).run(
      String(prompt ?? '').trim(),
      String(statement1 ?? '').trim(),
      String(statement2 ?? '').trim(),
      String(correctAnswer),
      String(explanation ?? '').trim(),
      qId
    );

    // Regrade existing answers for this question
    const ansRows = db.prepare('SELECT session_id, selected_option FROM answers WHERE question_id = ?').all(qId) as Array<{
      session_id: string;
      selected_option: string;
    }>;
    for (const row of ansRows) {
      const isCorrect = row.selected_option === correctAnswer ? 1 : 0;
      db.prepare('UPDATE answers SET is_correct = ? WHERE session_id = ? AND question_id = ?').run(
        isCorrect,
        row.session_id,
        qId
      );
      const updated = recalculateSessionScore(row.session_id);
      if (updated) {
        broadcastToTeachers({ type: 'session:updated', session: updated });
      }
    }

    res.json({ questions: getQuestionsWithKeys() });
  });

  // Vite / Static Frontend Serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const host = req.headers.host || 'localhost:3000';
    const url = new URL(req.url || '/ws', `http://${host}`);
    const role = url.searchParams.get('role');
    const token = url.searchParams.get('token') || undefined;

    if (role === 'teacher') {
      if (!verifyTeacherToken(token)) {
        ws.close(1008, 'Unauthorized');
        return;
      }
      teacherClients.add(ws);
      sendJson(ws, {
        type: 'teacher:init',
        sessions: getAllSessionsPublic(),
        violations: getRecentViolations(80),
        config: getExamConfig(),
        unlockPin: getSetting('unlock_pin') ?? ''
      });
      ws.on('close', () => {
        teacherClients.delete(ws);
      });
      return;
    }

    if (role === 'student') {
      const sessionId = url.searchParams.get('sessionId') || '';
      if (!sessionId || !verifyStudentSession(sessionId, token)) {
        ws.close(1008, 'Unauthorized');
        return;
      }
      let set = studentClients.get(sessionId);
      if (!set) {
        set = new Set();
        studentClients.set(sessionId, set);
      }
      set.add(ws);

      const session = getSessionPublic(sessionId);
      if (session) {
        const safeSession = session.status === 'active' ? { ...session, correctCount: 0, score: 0, tiuPoints: 0 } : session;
        sendJson(ws, { type: 'student:sync', session: safeSession, config: getExamConfig() });
      }

      ws.on('close', () => {
        const s = studentClients.get(sessionId);
        if (s) {
          s.delete(ws);
          if (s.size === 0) studentClients.delete(sessionId);
        }
      });
      return;
    }

    if (role === 'scoreboard') {
      scoreboardClients.add(ws);
      sendJson(ws, { type: 'scoreboard:updated', scoreboard: buildPublicScoreboard() });
      ws.on('close', () => {
        scoreboardClients.delete(ws);
      });
      return;
    }

    ws.close(1008, 'Invalid role');
  });

  setInterval(finalizeExpiredSessions, 5000);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CBT Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
