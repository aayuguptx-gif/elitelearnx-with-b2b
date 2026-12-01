import { MasterQuizResult, LeaderboardEntry } from './MasterQuizTypes';
import { exportElementToPdfSafe } from '../../utils/safePdfExport';

function openPrintFallback(title: string, html: string): void {
  const win = window.open('', '_blank');
  if (win) {
    win.document.write(`<html><head><title>${title}</title></head><body>${html}</body></html>`);
    win.document.close();
    win.print();
  }
}

export async function downloadPersonalReportPdf(result: MasterQuizResult, roomTitle?: string): Promise<void> {
  const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  const bgCol = isDark ? '#222222' : '#F7F2E9';
  const textCol = isDark ? '#F7F2E9' : '#222222';
  const cardBg = isDark ? '#2A2A2A' : '#FFFDF9';
  const borderCol = isDark ? '#3A3A3A' : '#E5DACE';
  const mutedText = isDark ? '#A19D95' : '#625F58';

  const container = document.createElement('div');
  
  container.innerHTML = `
    <div style="font-family: system-ui, -apple-system, sans-serif; padding: 32px; background: ${bgCol}; color: ${textCol}; max-width: 800px; margin: 0 auto; border: 1px solid ${borderCol}; border-radius: 16px;">
      <!-- Header -->
      <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #7C4DEF; padding-bottom: 16px; margin-bottom: 24px;">
        <div>
          <h1 style="font-size: 24px; font-weight: 800; color: ${textCol}; margin: 0; letter-spacing: -0.5px;">EliteLearnX · Master Quiz</h1>
          <p style="font-size: 13px; color: ${mutedText}; margin: 4px 0 0 0;">Personal Performance & Assessment Report</p>
        </div>
        <div style="text-align: right;">
          <span style="font-size: 11px; font-weight: 700; background: #E9DFFF; color: #7C4DEF; padding: 4px 10px; border-radius: 9999px; text-transform: uppercase;">Verified Assessment</span>
          <p style="font-size: 11px; color: ${mutedText}; margin: 4px 0 0 0;">${new Date(result.submittedAt).toLocaleDateString()}</p>
        </div>
      </div>

      <!-- Candidate & Score Grid -->
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px;">
        <div style="background: ${cardBg}; padding: 16px; border-radius: 12px; border: 1px solid ${borderCol};">
          <p style="font-size: 11px; text-transform: uppercase; font-weight: 700; color: ${mutedText}; margin: 0 0 4px 0;">Student Name</p>
          <p style="font-size: 16px; font-weight: 700; color: ${textCol}; margin: 0;">${result.displayName}</p>
          ${roomTitle ? `<p style="font-size: 12px; color: #7C4DEF; margin: 4px 0 0 0;">Room: ${roomTitle}</p>` : ''}
        </div>
        <div style="background: ${cardBg}; padding: 16px; border-radius: 12px; border: 1px solid ${borderCol}; text-align: right;">
          <p style="font-size: 11px; text-transform: uppercase; font-weight: 700; color: ${mutedText}; margin: 0 0 4px 0;">Final Score</p>
          <p style="font-size: 24px; font-weight: 900; color: #7C4DEF; margin: 0;">${result.score} / ${result.totalQuestions * 10}</p>
        </div>
      </div>

      <!-- Key Metrics Cards -->
      <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px;">
        <div style="background: ${isDark ? '#1b3b2b' : '#DCEDE2'}; border: 1px solid ${isDark ? '#2e6b4d' : '#A3D9B1'}; padding: 12px; border-radius: 10px; text-align: center;">
          <span style="font-size: 10px; font-weight: 700; color: ${isDark ? '#4ade80' : '#166534'}; text-transform: uppercase; display: block;">Correct</span>
          <strong style="font-size: 18px; color: ${isDark ? '#86efac' : '#14532D'};">${result.correctCount}</strong>
        </div>
        <div style="background: ${isDark ? '#451a03' : '#FBE8E6'}; border: 1px solid ${isDark ? '#78350f' : '#F3B3AD'}; padding: 12px; border-radius: 10px; text-align: center;">
          <span style="font-size: 10px; font-weight: 700; color: ${isDark ? '#f87171' : '#991B1B'}; text-transform: uppercase; display: block;">Incorrect</span>
          <strong style="font-size: 18px; color: ${isDark ? '#fca5a5' : '#7F1D1D'};">${result.incorrectCount}</strong>
        </div>
        <div style="background: ${isDark ? '#3b2f63' : '#E9DFFF'}; border: 1px solid ${isDark ? '#6d52b9' : '#C4A7FF'}; padding: 12px; border-radius: 10px; text-align: center;">
          <span style="font-size: 10px; font-weight: 700; color: ${isDark ? '#c084fc' : '#5B21B6'}; text-transform: uppercase; display: block;">Accuracy</span>
          <strong style="font-size: 18px; color: ${isDark ? '#e9d5ff' : '#4C1D95'};">${result.accuracy}%</strong>
        </div>
        <div style="background: ${cardBg}; border: 1px solid ${borderCol}; padding: 12px; border-radius: 10px; text-align: center;">
          <span style="font-size: 10px; font-weight: 700; color: ${mutedText}; text-transform: uppercase; display: block;">Time Spent</span>
          <strong style="font-size: 18px; color: ${textCol};">${Math.floor(result.completionTimeSeconds / 60)}m ${result.completionTimeSeconds % 60}s</strong>
        </div>
      </div>

      <!-- Topic Performance Breakdown -->
      ${result.topicPerformance && result.topicPerformance.length > 0 ? `
        <div style="margin-bottom: 24px;">
          <h3 style="font-size: 14px; font-weight: 700; color: ${textCol}; margin: 0 0 12px 0; border-bottom: 1px solid ${borderCol}; padding-bottom: 6px;">Topic Comprehension Breakdown</h3>
          <div>
            ${result.topicPerformance.map(t => `
              <div style="margin-bottom: 8px;">
                <div style="display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 4px;">
                  <span style="font-weight: 600; color: ${textCol};">${t.topic}</span>
                  <span style="font-weight: 700; color: #7C4DEF;">${t.correct}/${t.total} (${t.percentage}%)</span>
                </div>
                <div style="height: 6px; background: ${borderCol}; border-radius: 9999px; overflow: hidden;">
                  <div style="height: 100%; width: ${t.percentage}%; background: #7C4DEF; border-radius: 9999px;"></div>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <!-- Weak Topics -->
      ${result.weakTopics && result.weakTopics.length > 0 ? `
        <div style="background: ${isDark ? '#3d3000' : '#FFFBEB'}; border: 1px solid ${isDark ? '#854d0e' : '#FCD34D'}; padding: 12px 16px; border-radius: 10px; margin-bottom: 24px;">
          <h4 style="font-size: 12px; font-weight: 700; color: ${isDark ? '#fde047' : '#92400E'}; margin: 0 0 4px 0;">Recommended Study Focus Areas</h4>
          <p style="font-size: 12px; color: ${isDark ? '#fef08a' : '#78350F'}; margin: 0;">${result.weakTopics.join(' · ')}</p>
        </div>
      ` : ''}

      <!-- Question Review -->
      <div>
        <h3 style="font-size: 14px; font-weight: 700; color: ${textCol}; margin: 0 0 12px 0; border-bottom: 1px solid ${borderCol}; padding-bottom: 6px;">Detailed Question Analysis (${result.questionReview.length} Questions)</h3>
        ${result.questionReview.map((q, idx) => `
          <div style="background: ${cardBg}; border: 1px solid ${q.isCorrect ? (isDark ? '#2e6b4d' : '#DCEDE2') : (isDark ? '#78350f' : '#FBE8E6')}; border-left: 4px solid ${q.isCorrect ? '#166534' : '#991B1B'}; padding: 12px; border-radius: 8px; margin-bottom: 10px; font-size: 12px;">
            <p style="font-weight: 700; color: ${textCol}; margin: 0 0 6px 0;">Q${idx + 1}. ${q.question}</p>
            <div style="display: flex; gap: 12px; margin-bottom: 6px; color: ${mutedText};">
              <span style="color: ${q.isCorrect ? (isDark ? '#4ade80' : '#166534') : (isDark ? '#f87171' : '#991B1B')}; font-weight: 700;">Your Answer: ${q.userAnswer || 'Unanswered'}</span>
              ${!q.isCorrect ? `<span style="color: ${isDark ? '#4ade80' : '#166534'}; font-weight: 700;">Correct: ${q.correctAnswer}</span>` : ''}
            </div>
            ${q.explanation ? `<p style="font-size: 11px; color: ${mutedText}; background: ${isDark ? '#1f1f1f' : '#FFFFFF'}; padding: 6px 10px; border-radius: 6px; border: 1px solid ${borderCol}; margin: 4px 0 0 0;"><strong>Explanation:</strong> ${q.explanation}</p>` : ''}
          </div>
        `).join('')}
      </div>

      <!-- Footer -->
      <div style="margin-top: 32px; border-t: 1px solid ${borderCol}; padding-top: 16px; text-align: center; font-size: 10px; color: ${mutedText};">
        EliteLearnX AI Learning System · Generated for student ${result.displayName} · Master Quiz
      </div>
    </div>
  `;

  try {
    const resultExport = await exportElementToPdfSafe(container, {
      filename: `Master_Quiz_Report_${result.displayName.replace(/\s+/g, '_')}_${Date.now()}.pdf`,
      margin: 10,
    });
    if (!resultExport.ok && resultExport.reason !== 'already_exporting') {
      console.warn('html2pdf fallback to print dialog:', resultExport.reason, resultExport.error);
      openPrintFallback(`Master Quiz Report - ${result.displayName}`, container.innerHTML);
    }
  } finally {
    container.innerHTML = '';
    container.remove();
  }
}

export async function downloadOverallRankingReportPdf(leaderboard: LeaderboardEntry[], roomTitle: string, roomCode: string): Promise<void> {
  const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  const bgCol = isDark ? '#222222' : '#F7F2E9';
  const textCol = isDark ? '#F7F2E9' : '#222222';
  const cardBg = isDark ? '#2A2A2A' : '#FFFDF9';
  const borderCol = isDark ? '#3A3A3A' : '#E5DACE';
  const mutedText = isDark ? '#A19D95' : '#625F58';

  const container = document.createElement('div');
  
  container.innerHTML = `
    <div style="font-family: system-ui, -apple-system, sans-serif; padding: 32px; background: ${bgCol}; color: ${textCol}; max-width: 800px; margin: 0 auto; border: 1px solid ${borderCol}; border-radius: 16px;">
      <!-- Header -->
      <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #7C4DEF; padding-bottom: 16px; margin-bottom: 24px;">
        <div>
          <h1 style="font-size: 24px; font-weight: 800; color: ${textCol}; margin: 0; letter-spacing: -0.5px;">EliteLearnX · Competition Leaderboard</h1>
          <p style="font-size: 13px; color: ${mutedText}; margin: 4px 0 0 0;">Overall Master Quiz Ranking Report · Room Code: ${roomCode}</p>
        </div>
        <div style="text-align: right;">
          <span style="font-size: 11px; font-weight: 700; background: #E9DFFF; color: #7C4DEF; padding: 4px 10px; border-radius: 9999px; text-transform: uppercase;">Official Results</span>
          <p style="font-size: 11px; color: ${mutedText}; margin: 4px 0 0 0;">${new Date().toLocaleDateString()}</p>
        </div>
      </div>

      <div style="background: ${cardBg}; padding: 16px; border-radius: 12px; border: 1px solid ${borderCol}; margin-bottom: 24px;">
        <h2 style="font-size: 16px; font-weight: 700; color: ${textCol}; margin: 0 0 4px 0;">${roomTitle || 'Master Quiz Competition'}</h2>
        <p style="font-size: 12px; color: ${mutedText}; margin: 0;">Total Participating Students: ${leaderboard.length}</p>
      </div>

      <!-- Leaderboard Table -->
      <table style="width: 100%; border-collapse: collapse; font-size: 12px; text-align: left;">
        <thead>
          <tr style="background: ${isDark ? '#2e2e2e' : '#F0EFEC'}; border-bottom: 2px solid ${borderCol}; color: ${mutedText}; text-transform: uppercase; font-size: 10px; letter-spacing: 0.5px;">
            <th style="padding: 10px; text-align: center;">Rank</th>
            <th style="padding: 10px;">Participant</th>
            <th style="padding: 10px; text-align: center;">Score</th>
            <th style="padding: 10px; text-align: center;">Accuracy</th>
            <th style="padding: 10px; text-align: center;">Time</th>
          </tr>
        </thead>
        <tbody>
          ${leaderboard.map((entry) => `
            <tr style="border-bottom: 1px solid ${borderCol}; background: ${entry.rank === 1 ? (isDark ? '#3d3000' : '#FFFBEB') : entry.rank === 2 ? (isDark ? '#27272a' : '#F8FAFC') : entry.rank === 3 ? (isDark ? '#3d1d00' : '#FFF7ED') : cardBg};">
              <td style="padding: 10px; text-align: center; font-weight: 800; color: ${entry.rank === 1 ? '#D97706' : entry.rank === 2 ? '#475569' : entry.rank === 3 ? '#C2410C' : mutedText};">
                ${entry.rank === 1 ? '🥇 1st' : entry.rank === 2 ? '🥈 2nd' : entry.rank === 3 ? '🥉 3rd' : `#${entry.rank}`}
              </td>
              <td style="padding: 10px; font-weight: 700; color: ${textCol};">${entry.displayName}</td>
              <td style="padding: 10px; text-align: center; font-weight: 800; color: #7C4DEF;">${entry.score}</td>
              <td style="padding: 10px; text-align: center; font-weight: 600; color: #166534;">${entry.accuracy}%</td>
              <td style="padding: 10px; text-align: center; color: ${mutedText};">${Math.floor(entry.completionTimeSeconds / 60)}m ${entry.completionTimeSeconds % 60}s</td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <!-- Footer -->
      <div style="margin-top: 32px; border-t: 1px solid ${borderCol}; padding-top: 16px; text-align: center; font-size: 10px; color: ${mutedText};">
        EliteLearnX AI Learning System · Official Competition Leaderboard Export · Room ${roomCode}
      </div>
    </div>
  `;

  try {
    const resultExport = await exportElementToPdfSafe(container, {
      filename: `Master_Quiz_Leaderboard_${roomCode}_${Date.now()}.pdf`,
      margin: 10,
    });
    if (!resultExport.ok && resultExport.reason !== 'already_exporting') {
      console.warn('html2pdf fallback to print dialog:', resultExport.reason, resultExport.error);
      openPrintFallback(`Master Quiz Leaderboard - Room ${roomCode}`, container.innerHTML);
    }
  } finally {
    container.innerHTML = '';
    container.remove();
  }
}
