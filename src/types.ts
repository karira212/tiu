export type OptionKey = 'A' | 'B' | 'C' | 'D' | 'E';

export interface QuestionPublic {
  id: number;
  questionNumber: number;
  prompt: string;
  statement1: string;
  statement2: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  optionE: string;
}

export interface QuestionWithKey extends QuestionPublic {
  correctAnswer: OptionKey;
  explanation: string;
}

export interface ExamConfig {
  examTitle: string;
  durationMinutes: number;
  maxViolationsBeforeLock: number;
  allowPinUnlock: boolean;
  showExplanationAfterSubmit: boolean;
  isExamOpen: boolean;
  globalLock: boolean;
}

export interface StudentSessionPublic {
  id: string;
  studentName: string;
  studentClass: string;
  studentNis: string;
  status: 'active' | 'submitted';
  isLocked: boolean;
  lockReason: string | null;
  violationCount: number;
  answeredCount: number;
  totalQuestions: number;
  correctCount: number;
  score: number;
  tiuPoints: number;
  startedAt: number;
  endsAt: number;
  submittedAt: number | null;
  lastActivityAt: number;
  answers: Record<number, OptionKey>;
}

export interface ViolationLog {
  id: number;
  sessionId: string;
  studentName: string;
  studentClass: string;
  eventType: string;
  details: string;
  createdAt: number;
}

export interface GradedQuestionReview extends QuestionWithKey {
  studentAnswer: OptionKey | null;
  isCorrect: boolean;
}
