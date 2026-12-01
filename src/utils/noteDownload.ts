/**
 * Opens an authenticated academic or handwritten note HTML export in a new tab
 * using the stored Bearer token so `/api/notes/download/:id/:type` never relies
 * on unauthenticated browser navigation.
 */
export async function openAuthenticatedNoteDownload(
  noteId: string,
  type: 'academic' | 'handwritten'
): Promise<void> {
  if (!noteId) return;
  const targetUrl = `/api/notes/download/${encodeURIComponent(noteId)}/${type}`;
  const previewWin = window.open('', '_blank');

  try {
    const token = localStorage.getItem('token') || '';
    const res = await fetch(targetUrl, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });

    if (!res.ok) {
      const msg = await res.text().catch(() => '');
      if (previewWin && !previewWin.closed) {
        previewWin.document.open();
        previewWin.document.write(
          `<!DOCTYPE html><html><body style="font-family:sans-serif;padding:2rem;"><h2>Unable to load note export (${res.status})</h2><p>${msg ? msg.replace(/</g, '&lt;') : 'Please ensure you are signed in and own this note.'}</p></body></html>`
        );
        previewWin.document.close();
      }
      return;
    }

    const html = await res.text();
    if (previewWin && !previewWin.closed) {
      previewWin.document.open();
      previewWin.document.write(html);
      previewWin.document.close();
      return;
    }

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  } catch (err) {
    if (previewWin && !previewWin.closed) {
      previewWin.close();
    }
    console.error('[NoteDownload] Failed to open note download:', err);
  }
}
