import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  X,
  Trophy,
  ClipboardList,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  MinusCircle,
  Clock,
  Award,
  AlertCircle,
  Lock,
  Loader2,
  TrendingUp,
  FileBarChart2
} from 'lucide-react';
import StudentMonthlyReportPanel from '../reports/StudentMonthlyReportPanel';

export interface StudentMyReportItem {
  attemptId: string;
  examId: string;
  examTitle: string;
  subject: string;
  topic?: string;
  roomCode?: string;
  status: 'submitted' | 'auto_submitted' | string;
  resultsReleased: boolean;
  admittedAt?: string;
  submittedAt?: string;
  score: number | null;
  marksObtained: number | null;
  totalMarks: number;
  totalQuestions: number;
  percentage: number | null;
  correctCount: number | null;
  incorrectCount: number | null;
  unansweredCount: number | null;
  totalTimeSeconds: number;
  xpAwarded: number;
  rank: number | null;
  totalParticipants: number;
  weakTopics: string[];
}

export interface StudentMyReportsSummary {
  totalTests: number;
  releasedCount: number;
  avgPercentage: number;
  bestPercentage: number;
  totalCorrect: number;
  totalQuestionsAttempted: number;
  overallAccuracy: number;
  totalXpFromTests: number;
  subjects: string[];
  subjectStats: Array<{
    subject: string;
    testCount: number;
    avgPercentage: number;
    bestPercentage: number;
  }>;
}

interface StudentMyReportsModalProps {
  open?: boolean;
  embedded?: boolean;
  instituteId: string;
  apiFetch: (url: string, options?: RequestInit) => Promise<any>;
  onClose?: () => void;
  onOpenDetailedReport: (examId: string) => void;
  initialTab?: 'tests' | 'monthly';
  themePrimary?: string;
}

function formatDurationSeconds(sec: number): string {
  const s = Math.max(0, Math.round(Number(sec || 0)));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
}

function getScoreBadgeClasses(pct: number): string {
  if (pct >= 80) return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800';
  if (pct >= 60) return 'bg-violet-50 text-[#6337D6] border-violet-200 dark:bg-violet-950/50 dark:text-[#C3B1FF] dark:border-violet-800';
  if (pct >= 40) return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800';
  return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800';
}

export default function StudentMyReportsModal({
  open = true,
  embedded = false,
  instituteId,
  apiFetch,
  onClose,
  onOpenDetailedReport,
  initialTab = 'tests',
  themePrimary = '#7C4DEF'
}: StudentMyReportsModalProps) {
  const [activeTab, setActiveTab] = useState<'tests' | 'monthly'>(initialTab);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [summary, setSummary] = useState<StudentMyReportsSummary | null>(null);
  const [reports, setReports] = useState<StudentMyReportItem[]>([]);
  const [selectedSubject, setSelectedSubject] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<'newest' | 'highest' | 'lowest'>('newest');

  useEffect(() => {
    if (open || embedded) {
      setActiveTab(initialTab);
    }
  }, [open, embedded, initialTab]);

  const fetchMyReports = useCallback(async () => {
    if (!instituteId) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await apiFetch(`/api/institute/${instituteId}/student/my-reports`);
      setSummary(res?.summary || null);
      setReports(Array.isArray(res?.reports) ? res.reports : []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load your saved test reports.');
    } finally {
      setLoading(false);
    }
  }, [instituteId, apiFetch]);

  useEffect(() => {
    if ((open || embedded) && instituteId) {
      fetchMyReports();
    }
  }, [open, embedded, instituteId, fetchMyReports]);

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = reports.filter(r => {
      if (selectedSubject !== 'all' && (r.subject || 'General').toLowerCase() !== selectedSubject.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return (
        (r.examTitle || '').toLowerCase().includes(q) ||
        (r.subject || '').toLowerCase().includes(q) ||
        (r.topic || '').toLowerCase().includes(q) ||
        (r.roomCode || '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'highest') {
        return Number(b.percentage ?? -1) - Number(a.percentage ?? -1);
      }
      if (sortBy === 'lowest') {
        return Number(a.percentage ?? 999) - Number(b.percentage ?? 999);
      }
      return new Date(b.submittedAt || 0).getTime() - new Date(a.submittedAt || 0).getTime();
    });
  }, [reports, selectedSubject, searchQuery, sortBy]);

  if (!embedded && !open) return null;

  const content = (
    <>
      {/* Header */}
      <div className="px-4 sm:px-6 py-4 border-b border-[#E5DACE] dark:border-[#2E2E2E] bg-[#FCF8F5] dark:bg-[#252525] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-10 h-10 rounded-2xl text-white flex items-center justify-center shrink-0 shadow-sm"
            style={{ backgroundColor: themePrimary }}
          >
            <ClipboardList className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[#171613] dark:text-white truncate">
              My Test Reports & Monthly PDF
            </h2>
            <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] truncate">
              All your submitted tests, scores, batch ranks, and downloadable monthly PDF reports
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={fetchMyReports}
            disabled={loading}
            className="p-2 sm:px-3 sm:py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#3A3A3A] bg-white dark:bg-[#1E1E1E] hover:bg-[#F7F2E9] dark:hover:bg-[#2A2A2A] text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Refresh reports from database"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              style={{ color: themePrimary }}
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          {!embedded && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close My Reports"
              className="p-1.5 rounded-xl hover:bg-gray-200 dark:hover:bg-[#333333] text-[#625F58] dark:text-[#A19D95] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      {/* Tab Bar */}
      <div className="px-4 sm:px-6 py-2.5 border-b border-[#E5DACE] dark:border-[#2E2E2E] bg-white dark:bg-[#1A1A1A] flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('tests')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border transition-colors ${
            activeTab === 'tests'
              ? 'text-white border-transparent shadow-xs'
              : 'bg-[#FCF8F5] dark:bg-[#252525] border-[#E5DACE] dark:border-[#383838] text-[#625F58] dark:text-[#A19D95] hover:bg-[#F7F2E9] dark:hover:bg-[#2C2C2C]'
          }`}
          style={activeTab === 'tests' ? { backgroundColor: themePrimary } : undefined}
        >
          <ClipboardList className="h-3.5 w-3.5" />
          <span>Test Reports Archive</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('monthly')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border transition-colors ${
            activeTab === 'monthly'
              ? 'text-white border-transparent shadow-xs'
              : 'bg-[#FCF8F5] dark:bg-[#252525] border-[#E5DACE] dark:border-[#383838] text-[#625F58] dark:text-[#A19D95] hover:bg-[#F7F2E9] dark:hover:bg-[#2C2C2C]'
          }`}
          style={activeTab === 'monthly' ? { backgroundColor: themePrimary } : undefined}
        >
          <FileBarChart2 className="h-3.5 w-3.5" />
          <span>Monthly Report PDF</span>
        </button>
      </div>

      {/* Body */}
      <div className={`${embedded ? '' : 'flex-1 overflow-y-auto '}p-4 sm:p-6 space-y-5`}>
          {activeTab === 'monthly' ? (
            <StudentMonthlyReportPanel
              instituteId={instituteId}
              canEditRemark={false}
              themePrimary={themePrimary}
              apiFetch={apiFetch}
              onOpenFullReport={(examId) => onOpenDetailedReport(examId)}
            />
          ) : (
            <>
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* KPI Summary Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333]">
              <span className="text-[10px] uppercase font-bold text-[#625F58] dark:text-[#A19D95] block">
                Tests Taken
              </span>
              <p className="text-xl sm:text-2xl font-extrabold text-[#171613] dark:text-white mt-0.5">
                {summary?.totalTests ?? reports.length}
              </p>
              <span className="text-[10px] text-[#7C4DEF] dark:text-[#C3B1FF] font-semibold">
                Permanently Saved
              </span>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333]">
              <span className="text-[10px] uppercase font-bold text-[#625F58] dark:text-[#A19D95] block">
                Average Score
              </span>
              <p className="text-xl sm:text-2xl font-extrabold text-[#7C4DEF] dark:text-[#C3B1FF] mt-0.5">
                {summary?.avgPercentage ?? 0}%
              </p>
              <span className="text-[10px] text-[#625F58] dark:text-[#A19D95]">
                Across {summary?.releasedCount ?? 0} released
              </span>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333]">
              <span className="text-[10px] uppercase font-bold text-[#625F58] dark:text-[#A19D95] block">
                Best Score
              </span>
              <p className="text-xl sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {summary?.bestPercentage ?? 0}%
              </p>
              <span className="text-[10px] text-[#625F58] dark:text-[#A19D95] flex items-center gap-1">
                <Award className="h-3 w-3 text-amber-500" />
                {summary?.totalXpFromTests ?? 0} XP earned
              </span>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333]">
              <span className="text-[10px] uppercase font-bold text-[#625F58] dark:text-[#A19D95] block">
                Overall Accuracy
              </span>
              <p className="text-xl sm:text-2xl font-extrabold text-[#171613] dark:text-white mt-0.5">
                {summary?.overallAccuracy ?? 0}%
              </p>
              <span className="text-[10px] text-[#625F58] dark:text-[#A19D95]">
                {summary?.totalCorrect ?? 0} / {summary?.totalQuestionsAttempted ?? 0} correct
              </span>
            </div>
          </div>

          {/* Subject Performance Filter Pills */}
          {summary && summary.subjectStats && summary.subjectStats.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedSubject('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  selectedSubject === 'all'
                    ? 'bg-[#7C4DEF] text-white border-[#7C4DEF]'
                    : 'bg-white dark:bg-[#252525] text-[#625F58] dark:text-[#D5D1C8] border-[#E5DACE] dark:border-[#3A3A3A] hover:border-[#7C4DEF]'
                }`}
              >
                All Subjects ({reports.length})
              </button>
              {summary.subjectStats.map(st => (
                <button
                  key={st.subject}
                  type="button"
                  onClick={() => setSelectedSubject(st.subject)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                    selectedSubject.toLowerCase() === st.subject.toLowerCase()
                      ? 'bg-[#7C4DEF] text-white border-[#7C4DEF]'
                      : 'bg-white dark:bg-[#252525] text-[#625F58] dark:text-[#D5D1C8] border-[#E5DACE] dark:border-[#3A3A3A] hover:border-[#7C4DEF]'
                  }`}
                >
                  <span>{st.subject}</span>
                  <span className="opacity-80 text-[10px]">
                    ({st.testCount} • {st.avgPercentage}% avg)
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Search & Sort Bar */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-[#625F58] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search by test name, subject, topic, or room code..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#3A3A3A] bg-white dark:bg-[#252525] text-xs text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
              />
            </div>
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as any)}
              className="px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#3A3A3A] bg-white dark:bg-[#252525] text-xs font-semibold text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
            >
              <option value="newest">Sort: Newest First</option>
              <option value="highest">Sort: Highest Score</option>
              <option value="lowest">Sort: Lowest Score</option>
            </select>
          </div>

          {/* Reports List */}
          {loading && reports.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Loader2 className="h-8 w-8 text-[#7C4DEF] animate-spin mx-auto" />
              <p className="text-xs text-[#625F58] dark:text-[#A19D95]">
                Loading your permanent test reports from database...
              </p>
            </div>
          ) : filteredReports.length === 0 ? (
            <div className="py-12 text-center rounded-2xl border border-dashed border-[#E5DACE] dark:border-[#3A3A3A] bg-[#FCF8F5] dark:bg-[#252525] space-y-2 px-4">
              <TrendingUp className="h-8 w-8 text-[#7C4DEF]/70 mx-auto" />
              <p className="text-sm font-bold text-[#171613] dark:text-white">
                {reports.length === 0 ? 'No Completed Test Reports Yet' : 'No Reports Match Your Filters'}
              </p>
              <p className="text-xs text-[#625F58] dark:text-[#A19D95]">
                {reports.length === 0
                  ? 'Once you submit any institute test, your complete scorecard, solutions, and rank are saved here permanently.'
                  : 'Try clearing the search query or switching back to All Subjects.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredReports.map(rep => {
                const pct = rep.percentage ?? 0;
                return (
                  <div
                    key={rep.attemptId}
                    className="p-4 rounded-2xl bg-white dark:bg-[#242424] border border-[#E5DACE] dark:border-[#363636] hover:border-[#7C4DEF]/60 transition-colors flex flex-col justify-between gap-3.5 shadow-xs"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 mb-1">
                            <span className="px-2 py-0.5 rounded-md bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 text-[#6337D6] dark:text-[#C3B1FF] text-[10px] font-bold">
                              {rep.subject || 'General'}
                            </span>
                            {rep.topic && (
                              <span className="text-[10px] text-[#625F58] dark:text-[#A19D95] truncate max-w-[160px]">
                                • {rep.topic}
                              </span>
                            )}
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-[#323232] text-[#625F58] dark:text-[#A19D95] font-medium">
                              {rep.status === 'auto_submitted' ? 'Auto-Submitted' : 'Submitted'}
                            </span>
                          </div>
                          <h3 className="text-sm font-bold text-[#171613] dark:text-white leading-snug line-clamp-2">
                            {rep.examTitle}
                          </h3>
                          <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] mt-0.5">
                            {rep.submittedAt
                              ? new Date(rep.submittedAt).toLocaleString([], {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit'
                                })
                              : 'Recorded'}
                            {rep.roomCode ? ` • ${rep.roomCode}` : ''}
                          </p>
                        </div>

                        {rep.resultsReleased && rep.percentage !== null ? (
                          <div className={`px-2.5 py-1.5 rounded-xl border text-right shrink-0 ${getScoreBadgeClasses(pct)}`}>
                            <p className="text-sm font-extrabold leading-none">{pct}%</p>
                            <p className="text-[10px] font-semibold mt-0.5">
                              {rep.marksObtained ?? rep.score}/{rep.totalMarks || rep.totalQuestions}
                            </p>
                          </div>
                        ) : (
                          <span className="px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-[10px] font-bold flex items-center gap-1 shrink-0">
                            <Lock className="h-3 w-3" />
                            Pending Release
                          </span>
                        )}
                      </div>

                      {rep.resultsReleased && (
                        <div className="grid grid-cols-4 gap-1.5 text-[11px] pt-1">
                          <div className="px-2 py-1.5 rounded-lg bg-[#FCF8F5] dark:bg-[#1E1E1E] border border-[#E5DACE]/70 dark:border-[#333333]">
                            <span className="text-[9px] uppercase text-[#625F58] dark:text-[#A19D95] block">Rank</span>
                            <span className="font-bold text-amber-700 dark:text-amber-400">
                              {rep.rank ? `#${rep.rank}/${rep.totalParticipants}` : '-'}
                            </span>
                          </div>
                          <div className="px-2 py-1.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50">
                            <span className="text-[9px] uppercase text-emerald-700 dark:text-emerald-300 flex items-center gap-0.5">
                              <CheckCircle2 className="h-2.5 w-2.5" /> Correct
                            </span>
                            <span className="font-bold text-emerald-800 dark:text-emerald-200">
                              {rep.correctCount ?? 0}/{rep.totalQuestions}
                            </span>
                          </div>
                          <div className="px-2 py-1.5 rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/50">
                            <span className="text-[9px] uppercase text-rose-700 dark:text-rose-300 flex items-center gap-0.5">
                              <XCircle className="h-2.5 w-2.5" /> Wrong
                            </span>
                            <span className="font-bold text-rose-800 dark:text-rose-200">
                              {rep.incorrectCount ?? 0}
                            </span>
                          </div>
                          <div className="px-2 py-1.5 rounded-lg bg-gray-50 dark:bg-[#1E1E1E] border border-gray-200/80 dark:border-[#333333]">
                            <span className="text-[9px] uppercase text-[#625F58] dark:text-[#A19D95] flex items-center gap-0.5">
                              <Clock className="h-2.5 w-2.5" /> Time
                            </span>
                            <span className="font-bold text-[#171613] dark:text-white">
                              {formatDurationSeconds(rep.totalTimeSeconds)}
                            </span>
                          </div>
                        </div>
                      )}

                      {rep.resultsReleased && rep.weakTopics && rep.weakTopics.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <span className="text-[10px] font-semibold text-[#625F58] dark:text-[#A19D95]">
                            Focus Topics:
                          </span>
                          {rep.weakTopics.slice(0, 3).map(wt => (
                            <span
                              key={wt}
                              className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800 text-[10px] font-medium"
                            >
                              {wt}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {rep.resultsReleased ? (
                      <button
                        type="button"
                        onClick={() => onOpenDetailedReport(rep.examId)}
                        className="w-full py-2 px-3 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 transition-colors shadow-xs"
                      >
                        <Trophy className="h-3.5 w-3.5" />
                        <span>View Full Report, Solutions & PDF</span>
                      </button>
                    ) : (
                      <div className="p-2.5 rounded-xl bg-[#FCF8F5] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#333333] text-[11px] text-[#625F58] dark:text-[#A19D95] flex items-center gap-1.5">
                        <MinusCircle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                        <span>Attempt saved safely. Results will appear once released by your teacher.</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
            </>
          )}
      </div>
    </>
  );

  if (embedded) {
    return (
      <div className="bg-white dark:bg-[#1E1E1E] text-[#171613] dark:text-[#F3F1EC] rounded-2xl w-full flex flex-col border border-[#E5DACE] dark:border-[#2E2E2E] shadow-xs overflow-hidden">
        {content}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-40 bg-black/65 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-6 overflow-y-auto">
      <div className="bg-white dark:bg-[#1E1E1E] text-[#171613] dark:text-[#F3F1EC] rounded-3xl max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-[#E5DACE] dark:border-[#2E2E2E] overflow-hidden">
        {content}
      </div>
    </div>
  );
}
