import { strict as assert } from 'assert';

export async function runPublicLinkTest() {
  console.log('=== RUNNING PUBLIC LINK END-TO-END VERIFICATION TEST ===');

  const baseUrl = 'http://localhost:3000';
  const token = 'admin-id';
  
  // 1. Fetch notes list or create a note
  const listRes = await fetch(`${baseUrl}/api/notes/list`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const listData = await listRes.json();
  let noteId = listData.notes?.[0]?.id;

  if (!noteId) {
    const createRes = await fetch(`${baseUrl}/api/notes/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        videoTitle: 'Public Link Testing Lecture Notes',
        extractedText: 'Comprehensive physics notes covering quantum mechanics, wave functions, and Schrödinger equation.',
        notesType: 'Revision Notes',
        studySource: 'topic'
      })
    });
    const createData = await createRes.json();
    console.log('Create Note Raw Response:', createData);
    noteId = createData.id || createData.note?.id || createData.data?.id || createData.noteId;
  }

  console.log('1. Test Note ID:', noteId);
  assert(noteId, 'Note ID must be present');

  // 2. Check initial share status
  const statusRes1 = await fetch(`${baseUrl}/api/notes/share-status/${noteId}`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const statusData1 = await statusRes1.json();
  console.log('2. Initial Share Status:', statusData1);

  // 3. Enable Public Link
  const shareRes = await fetch(`${baseUrl}/api/notes/share`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ noteId, isPublic: true })
  });
  const shareData = await shareRes.json();
  console.log('3. Enable Public Link Response:', shareData);
  assert.equal(shareData.success, true, 'Share toggle must succeed');
  assert.equal(shareData.isPublic, true, 'isPublic must be true');
  assert(shareData.shareSlug, 'shareSlug must be generated');

  const shareSlug = shareData.shareSlug;

  // 4. Test Unauthenticated Public Access
  const publicRes = await fetch(`${baseUrl}/api/public-note/${shareSlug}`);
  const publicData = await publicRes.json();
  console.log('4. Unauthenticated Public Access Response Status:', publicRes.status);
  console.log('   Public Note Title:', publicData.note?.title);
  assert.equal(publicRes.status, 200, 'Public note fetch should return HTTP 200');
  assert.equal(publicData.success, true, 'Public note fetch should succeed');

  // 5. Disable Public Link
  const disableRes = await fetch(`${baseUrl}/api/notes/share`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ noteId, isPublic: false })
  });
  const disableData = await disableRes.json();
  console.log('5. Disable Public Link Response:', disableData);
  assert.equal(disableData.isPublic, false, 'isPublic should now be false');

  // 6. Test Unauthenticated Access when Disabled -> Should return 404
  const disabledPublicRes = await fetch(`${baseUrl}/api/public-note/${shareSlug}`);
  console.log('6. Unauthenticated Access When Disabled Status:', disabledPublicRes.status);
  assert.equal(disabledPublicRes.status, 404, 'Disabled public note must return HTTP 404 for unauthenticated visitors');

  console.log('\n=== ALL PUBLIC LINK VERIFICATION CHECKS PASSED SUCCESSFULLY! ===');
}
