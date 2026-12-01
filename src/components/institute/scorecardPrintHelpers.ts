import { exportElementToPdfSafe } from '../../utils/safePdfExport';

  export const printStudentScorecard = (reportData: any) => {
    if (!reportData) return;
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      window.print();
      return;
    }

    const exam = reportData.exam || {};
    const myAttempt = reportData.myAttempt || {};
    const questions = reportData.studentDetailedQuestions || [];
    const leaderboard = reportData.leaderboard || [];
    const myRankIdx = leaderboard.findIndex((item: any) => item.studentUserId === myAttempt.studentUserId);
    const myRank = myRankIdx >= 0 ? myRankIdx + 1 : '-';

    const questionRows = questions.map((q: any) => {
      const statusBadge =
        q.status === 'correct'
          ? '<span style="background:#dcfce7; color:#15803d; padding:2px 8px; border-radius:6px; font-weight:bold; font-size:12px;">✓ Correct</span>'
          : q.status === 'incorrect'
          ? '<span style="background:#fee2e2; color:#b91c1c; padding:2px 8px; border-radius:6px; font-weight:bold; font-size:12px;">✗ Incorrect</span>'
          : '<span style="background:#f3f4f6; color:#4b5563; padding:2px 8px; border-radius:6px; font-weight:bold; font-size:12px;">○ Unanswered</span>';

      const optionsHtml = (q.options || []).map((opt: any, optIdx: number) => {
        const text = typeof opt === 'string' ? opt : (opt.text || opt.title || String(opt));
        const isSelected = q.selectedText && q.selectedText.trim() === text.trim();
        const isCorrect = q.correctText && q.correctText.trim() === text.trim();

        let optStyle = 'border:1px solid #e5e7eb; background:#f9fafb; padding:8px 12px; border-radius:8px; margin-top:6px; font-size:13px;';
        let badge = '';

        if (isSelected && isCorrect) {
          optStyle = 'border:2px solid #22c55e; background:#f0fdf4; color:#14532d; font-weight:bold; padding:8px 12px; border-radius:8px; margin-top:6px; font-size:13px;';
          badge = ' <span style="font-size:11px; color:#15803d; margin-left:6px;">(Your Correct Answer)</span>';
        } else if (isSelected && !isCorrect) {
          optStyle = 'border:2px solid #ef4444; background:#fef2f2; color:#7f1d1d; font-weight:bold; padding:8px 12px; border-radius:8px; margin-top:6px; font-size:13px;';
          badge = ' <span style="font-size:11px; color:#b91c1c; margin-left:6px;">(Your Choice - Wrong)</span>';
        } else if (isCorrect) {
          optStyle = 'border:2px solid #22c55e; background:#f0fdf4; color:#14532d; font-weight:bold; padding:8px 12px; border-radius:8px; margin-top:6px; font-size:13px;';
          badge = ' <span style="font-size:11px; color:#15803d; margin-left:6px;">(Correct Answer)</span>';
        }

        return `<div style="${optStyle}"><strong>${optIdx + 1}.</strong> ${text}${badge}</div>`;
      }).join('');

      return `
        <div style="border:1px solid #e5e7eb; border-radius:12px; padding:16px; margin-bottom:16px; background:#ffffff; page-break-inside:avoid;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
            <div style="font-weight:bold; font-size:14px; color:#111827;">Q${q.questionNumber}. ${q.question}</div>
            <div style="margin-left:12px; flex-shrink:0;">${statusBadge}</div>
          </div>
          <div style="margin-bottom:10px;">${optionsHtml}</div>
          <div style="background:#faf5ff; border:1px solid #e9d5ff; border-radius:8px; padding:10px 14px; margin-top:10px;">
            <strong style="color:#7c3aed; font-size:12px;">💡 Concept Explanation:</strong>
            <p style="margin:4px 0 0 0; font-size:12px; color:#374151; line-height:1.5;">${q.explanation || 'No explanation provided.'}</p>
          </div>
        </div>
      `;
    }).join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Test Scorecard - ${exam.title || 'Exam'}</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #ffffff; color: #111827; margin: 0; padding: 24px; }
            @media print {
              .no-print { display: none !important; }
              body { padding: 0; }
            }
          </style>
        </head>
        <body>
          <div class="no-print" style="margin-bottom: 20px; display: flex; justify-content: flex-end; gap: 10px;">
            <button onclick="window.print()" style="background: #7c3aed; color: #ffffff; border: none; padding: 10px 20px; border-radius: 8px; font-weight: bold; font-size: 13px; cursor: pointer;">Print / Save PDF</button>
            <button onclick="window.close()" style="background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; padding: 10px 16px; border-radius: 8px; font-size: 13px; cursor: pointer;">Close</button>
          </div>

          <div style="border-bottom: 2px solid #7c3aed; padding-bottom: 16px; margin-bottom: 20px;">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <div>
                <h1 style="font-size: 20px; font-weight: 800; margin: 0 0 4px 0; color: #111827;">${exam.title || 'Institute Test'}</h1>
                <p style="margin: 0; font-size: 13px; color: #6b7280;">Subject: ${exam.subject || 'General'} ${exam.topic ? `• Topic: ${exam.topic}` : ''}</p>
              </div>
              <div style="text-align: right;">
                <span style="background: #ede9fe; color: #7c3aed; font-weight: bold; font-size: 11px; padding: 4px 10px; border-radius: 9999px; text-transform: uppercase;">Official Scorecard</span>
                <p style="margin: 4px 0 0 0; font-size: 11px; color: #6b7280;">Date: ${new Date().toLocaleDateString()}</p>
              </div>
            </div>
          </div>

          <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px;">
            <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; padding: 12px;">
              <span style="font-size: 11px; color: #6b7280; font-weight: 600; text-transform: uppercase;">Student</span>
              <p style="font-size: 15px; font-weight: bold; margin: 4px 0 0 0;">${myAttempt.studentName || 'Student'}</p>
            </div>
            <div style="background: #ede9fe; border: 1px solid #ddd6fe; border-radius: 10px; padding: 12px;">
              <span style="font-size: 11px; color: #7c3aed; font-weight: 600; text-transform: uppercase;">Total Score</span>
              <p style="font-size: 18px; font-weight: 800; color: #6d28d9; margin: 4px 0 0 0;">${myAttempt.marksObtained ?? myAttempt.score ?? 0} / ${myAttempt.totalMarksPossible ?? myAttempt.totalQuestions ?? 0} (${myAttempt.percentage ?? 0}%)</p>
            </div>
            <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 10px; padding: 12px;">
              <span style="font-size: 11px; color: #15803d; font-weight: 600; text-transform: uppercase;">Accuracy</span>
              <p style="font-size: 15px; font-weight: bold; color: #166534; margin: 4px 0 0 0;">${myAttempt.correctCount ?? 0} Correct / ${myAttempt.incorrectCount ?? 0} Wrong</p>
            </div>
            <div style="background: #fef3c7; border: 1px solid #fde68a; border-radius: 10px; padding: 12px;">
              <span style="font-size: 11px; color: #b45309; font-weight: 600; text-transform: uppercase;">Batch Rank</span>
              <p style="font-size: 18px; font-weight: 800; color: #b45309; margin: 4px 0 0 0;">#${myRank} of ${leaderboard.length}</p>
            </div>
          </div>

          <h2 style="font-size: 16px; font-weight: 700; margin: 0 0 16px 0; color: #111827;">Detailed Question Solutions & Explanations</h2>
          ${questionRows}
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  export const downloadStudentScorecardPdf = async (reportData: any, setIsGeneratingPdf: (v: boolean) => void) => {
    if (!reportData) return;
    setIsGeneratingPdf(true);
    try {
      const exam = reportData.exam || {};
      const myAttempt = reportData.myAttempt || {};
      const questions = reportData.studentDetailedQuestions || [];
      const leaderboard = reportData.leaderboard || [];
      const myRankIdx = leaderboard.findIndex((item: any) => item.studentUserId === myAttempt.studentUserId);
      const myRank = myRankIdx >= 0 ? myRankIdx + 1 : '-';

      const questionRows = questions.map((q: any) => {
        const statusBadge =
          q.status === 'correct'
            ? '<span style="background:#dcfce7; color:#15803d; padding:2px 8px; border-radius:6px; font-weight:bold; font-size:11px;">✓ Correct</span>'
            : q.status === 'incorrect'
            ? '<span style="background:#fee2e2; color:#b91c1c; padding:2px 8px; border-radius:6px; font-weight:bold; font-size:11px;">✗ Incorrect</span>'
            : '<span style="background:#f3f4f6; color:#4b5563; padding:2px 8px; border-radius:6px; font-weight:bold; font-size:11px;">○ Unanswered</span>';

        const optionsHtml = (q.options || []).map((opt: any, optIdx: number) => {
          const text = typeof opt === 'string' ? opt : (opt.text || opt.title || String(opt));
          const isSelected = q.selectedText && q.selectedText.trim() === text.trim();
          const isCorrect = q.correctText && q.correctText.trim() === text.trim();

          let optStyle = 'border:1px solid #e5e7eb; background:#f9fafb; padding:6px 10px; border-radius:6px; margin-top:4px; font-size:12px;';
          let badge = '';

          if (isSelected && isCorrect) {
            optStyle = 'border:2px solid #22c55e; background:#f0fdf4; color:#14532d; font-weight:bold; padding:6px 10px; border-radius:6px; margin-top:4px; font-size:12px;';
            badge = ' <span style="font-size:10px; color:#15803d; margin-left:6px;">(Your Correct Choice)</span>';
          } else if (isSelected && !isCorrect) {
            optStyle = 'border:2px solid #ef4444; background:#fef2f2; color:#7f1d1d; font-weight:bold; padding:6px 10px; border-radius:6px; margin-top:4px; font-size:12px;';
            badge = ' <span style="font-size:10px; color:#b91c1c; margin-left:6px;">(Your Choice - Wrong)</span>';
          } else if (isCorrect) {
            optStyle = 'border:2px solid #22c55e; background:#f0fdf4; color:#14532d; font-weight:bold; padding:6px 10px; border-radius:6px; margin-top:4px; font-size:12px;';
            badge = ' <span style="font-size:10px; color:#15803d; margin-left:6px;">(Correct Answer)</span>';
          }

          return `<div style="${optStyle}"><strong>${optIdx + 1}.</strong> ${text}${badge}</div>`;
        }).join('');

        return `
          <div style="border:1px solid #e5e7eb; border-radius:10px; padding:12px; margin-bottom:12px; background:#ffffff; page-break-inside:avoid;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:6px;">
              <div style="font-weight:bold; font-size:13px; color:#111827;">Q${q.questionNumber}. ${q.question}</div>
              <div style="margin-left:8px; flex-shrink:0;">${statusBadge}</div>
            </div>
            <div style="margin-bottom:8px;">${optionsHtml}</div>
            <div style="background:#faf5ff; border:1px solid #e9d5ff; border-radius:6px; padding:8px 12px; margin-top:6px;">
              <strong style="color:#7c3aed; font-size:11px;">💡 Concept Explanation:</strong>
              <p style="margin:2px 0 0 0; font-size:11px; color:#374151; line-height:1.4;">${q.explanation || 'No explanation provided.'}</p>
            </div>
          </div>
        `;
      }).join('');

      const container = document.createElement('div');
      container.innerHTML = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 24px; color: #111827; background: #ffffff; max-width: 800px; margin: 0 auto;">
          <div style="border-bottom: 2px solid #7c3aed; padding-bottom: 16px; margin-bottom: 20px;">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <div>
                <h1 style="font-size: 20px; font-weight: 800; margin: 0 0 4px 0; color: #111827;">${exam.title || 'Institute Test'}</h1>
                <p style="margin: 0; font-size: 13px; color: #6b7280;">Subject: ${exam.subject || 'General'} ${exam.topic ? `• Topic: ${exam.topic}` : ''}</p>
              </div>
              <div style="text-align: right;">
                <span style="background: #ede9fe; color: #7c3aed; font-weight: bold; font-size: 11px; padding: 4px 10px; border-radius: 9999px; text-transform: uppercase;">Official Scorecard</span>
                <p style="margin: 4px 0 0 0; font-size: 11px; color: #6b7280;">Date: ${new Date().toLocaleDateString()}</p>
              </div>
            </div>
          </div>

          <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px;">
            <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; padding: 12px;">
              <span style="font-size: 11px; color: #6b7280; font-weight: 600; text-transform: uppercase;">Student</span>
              <p style="font-size: 14px; font-weight: bold; margin: 4px 0 0 0;">${myAttempt.studentName || 'Student'}</p>
            </div>
            <div style="background: #ede9fe; border: 1px solid #ddd6fe; border-radius: 10px; padding: 12px;">
              <span style="font-size: 11px; color: #7c3aed; font-weight: 600; text-transform: uppercase;">Total Score</span>
              <p style="font-size: 16px; font-weight: 800; color: #6d28d9; margin: 4px 0 0 0;">${myAttempt.marksObtained ?? myAttempt.score ?? 0} / ${myAttempt.totalMarksPossible ?? myAttempt.totalQuestions ?? 0} (${myAttempt.percentage ?? 0}%)</p>
            </div>
            <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 10px; padding: 12px;">
              <span style="font-size: 11px; color: #15803d; font-weight: 600; text-transform: uppercase;">Accuracy</span>
              <p style="font-size: 14px; font-weight: bold; color: #166534; margin: 4px 0 0 0;">${myAttempt.correctCount ?? 0} Correct / ${myAttempt.incorrectCount ?? 0} Wrong</p>
            </div>
            <div style="background: #fef3c7; border: 1px solid #fde68a; border-radius: 10px; padding: 12px;">
              <span style="font-size: 11px; color: #b45309; font-weight: 600; text-transform: uppercase;">Batch Rank</span>
              <p style="font-size: 16px; font-weight: 800; color: #b45309; margin: 4px 0 0 0;">#${myRank} of ${leaderboard.length}</p>
            </div>
          </div>

          <h2 style="font-size: 16px; font-weight: 700; margin: 0 0 16px 0; color: #111827;">Detailed Question Solutions & Explanations</h2>
          ${questionRows}
        </div>
      `;

      try {
        const result = await exportElementToPdfSafe(container, {
          filename: `Scorecard_${(exam.title || 'Exam').replace(/[^a-zA-Z0-9_-]/g, '_')}_${Date.now()}.pdf`,
          margin: 10,
        });
        if (!result.ok && result.reason !== 'already_exporting') {
          console.warn('html2pdf direct save skipped/failed, falling back to print window:', result.reason, result.error);
          printStudentScorecard(reportData);
        }
      } finally {
        container.innerHTML = '';
        container.remove();
      }
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  export const printExamOverviewReport = (reportData: any) => {
    if (!reportData) return;
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      window.print();
      return;
    }

    const exam = reportData.exam || {};
    const summary = reportData.summary || {};
    const leaderboard = reportData.leaderboard || [];

    const leaderboardRows = leaderboard.map((item: any, idx: number) => `
      <tr style="border-bottom: 1px solid #e5e7eb;">
        <td style="padding: 8px 12px; font-weight: bold; color: #7c3aed;">#${idx + 1}</td>
        <td style="padding: 8px 12px; font-weight: 600;">${item.studentName}</td>
        <td style="padding: 8px 12px;">${item.marksObtained} / ${item.totalMarks}</td>
        <td style="padding: 8px 12px; font-weight: bold;">${item.percentage}%</td>
        <td style="padding: 8px 12px;">${item.correctCount} / ${item.incorrectCount} / ${item.unansweredCount}</td>
        <td style="padding: 8px 12px; text-transform: capitalize;">${item.status}</td>
      </tr>
    `).join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Exam Performance Report - ${exam.title || 'Exam'}</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #ffffff; color: #111827; margin: 0; padding: 24px; }
            @media print {
              .no-print { display: none !important; }
              body { padding: 0; }
            }
          </style>
        </head>
        <body>
          <div class="no-print" style="margin-bottom: 20px; display: flex; justify-content: flex-end; gap: 10px;">
            <button onclick="window.print()" style="background: #7c3aed; color: #ffffff; border: none; padding: 10px 20px; border-radius: 8px; font-weight: bold; font-size: 13px; cursor: pointer;">Print / Save PDF</button>
            <button onclick="window.close()" style="background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; padding: 10px 16px; border-radius: 8px; font-size: 13px; cursor: pointer;">Close</button>
          </div>

          <div style="border-bottom: 2px solid #7c3aed; padding-bottom: 16px; margin-bottom: 20px;">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <div>
                <h1 style="font-size: 20px; font-weight: 800; margin: 0 0 4px 0; color: #111827;">${exam.title || 'Exam Report'}</h1>
                <p style="margin: 0; font-size: 13px; color: #6b7280;">Subject: ${exam.subject || 'General'} • Questions: ${exam.questionCount || 0} MCQs • Total Marks: ${exam.totalMarks || 0}</p>
              </div>
              <div style="text-align: right;">
                <span style="background: #ede9fe; color: #7c3aed; font-weight: bold; font-size: 11px; padding: 4px 10px; border-radius: 9999px; text-transform: uppercase;">Institute Exam Report</span>
                <p style="margin: 4px 0 0 0; font-size: 11px; color: #6b7280;">Date: ${new Date().toLocaleDateString()}</p>
              </div>
            </div>
          </div>

          <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px;">
            <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; padding: 12px;">
              <span style="font-size: 11px; color: #6b7280; font-weight: 600; text-transform: uppercase;">Submitted / Eligible</span>
              <p style="font-size: 18px; font-weight: bold; margin: 4px 0 0 0;">${summary.submittedCount || 0} / ${summary.eligibleStudentsCount || 0} (${summary.completionRatePct || 0}%)</p>
            </div>
            <div style="background: #ede9fe; border: 1px solid #ddd6fe; border-radius: 10px; padding: 12px;">
              <span style="font-size: 11px; color: #7c3aed; font-weight: 600; text-transform: uppercase;">Batch Average</span>
              <p style="font-size: 18px; font-weight: 800; color: #6d28d9; margin: 4px 0 0 0;">${summary.avgPercentage || 0}% (${summary.avgMarks || 0} Marks)</p>
            </div>
            <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 10px; padding: 12px;">
              <span style="font-size: 11px; color: #15803d; font-weight: 600; text-transform: uppercase;">Toppers (80%+)</span>
              <p style="font-size: 18px; font-weight: bold; color: #166534; margin: 4px 0 0 0;">${summary.distribution?.excellent_80_100 || 0} Students</p>
            </div>
            <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 10px; padding: 12px;">
              <span style="font-size: 11px; color: #b91c1c; font-weight: 600; text-transform: uppercase;">Absentees</span>
              <p style="font-size: 18px; font-weight: bold; color: #991b1b; margin: 4px 0 0 0;">${summary.absentCount || 0} Students</p>
            </div>
          </div>

          <h2 style="font-size: 16px; font-weight: 700; margin: 0 0 12px 0;">Student Rank Leaderboard</h2>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px; text-align: left;">
            <thead>
              <tr style="background: #f9fafb; border-bottom: 2px solid #e5e7eb;">
                <th style="padding: 8px 12px;">Rank</th>
                <th style="padding: 8px 12px;">Student Name</th>
                <th style="padding: 8px 12px;">Marks</th>
                <th style="padding: 8px 12px;">Percentage</th>
                <th style="padding: 8px 12px;">Accuracy (C / W / U)</th>
                <th style="padding: 8px 12px;">Status</th>
              </tr>
            </thead>
            <tbody>
              ${leaderboardRows}
            </tbody>
          </table>
        </body>
      </html>
    `);
    printWindow.document.close();
  };
