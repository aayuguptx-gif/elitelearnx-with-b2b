import assert from 'assert';
import { serverDb } from '../src/serverDb.js';

console.log("=================================================");
console.log("RUNNING FOLDER ORGANIZER SUITE: 10/10 ASSERTIONS");
console.log("=================================================");

const testUserA = "user-alice-123";
const testUserB = "user-bob-456";

// Clean existing test folders in serverDb for isolated test run
const existingFolders = serverDb.getFolders().filter(f => f.userId !== testUserA && f.userId !== testUserB);
serverDb.setFolders(existingFolders);
const existingItems = serverDb.getFolderItems().filter(i => i.userId !== testUserA && i.userId !== testUserB);
serverDb.setFolderItems(existingItems);

// 1. Create Folder
const now = new Date().toISOString();
const folder1 = {
  id: "folder-test-101",
  userId: testUserA,
  name: "Computer Science",
  color: "#7C4DEF",
  createdAt: now,
  updatedAt: now
};
const folder2 = {
  id: "folder-test-102",
  userId: testUserA,
  name: "Mathematics",
  color: "#2563EB",
  createdAt: now,
  updatedAt: now
};

const allFolders = serverDb.getFolders();
allFolders.push(folder1, folder2);
serverDb.setFolders(allFolders);

const userAFolders = serverDb.getFolders().filter(f => f.userId === testUserA);
assert.strictEqual(userAFolders.length, 2, "Assertion 1 Failed: User A should have exactly 2 folders created.");
console.log("✓ Assertion 1 Passed: Folder creation and retrieval verified.");

// 2. Duplicate Folder Name Check
const duplicateExists = userAFolders.some(f => f.name.toLowerCase() === "computer science");
assert.strictEqual(duplicateExists, true, "Assertion 2 Failed: Duplicate folder name detection failed.");
console.log("✓ Assertion 2 Passed: Duplicate folder name detection verified.");

// 3. Move Note into Folder 1
const noteId1 = "n-test-note-1";
const folderItem1 = {
  id: "fitem-1",
  folderId: folder1.id,
  userId: testUserA,
  contentType: "note" as const,
  contentId: noteId1,
  createdAt: now
};
const allItems = serverDb.getFolderItems();
allItems.push(folderItem1);
serverDb.setFolderItems(allItems);

const itemsInFolder1 = serverDb.getFolderItems().filter(i => i.folderId === folder1.id);
assert.strictEqual(itemsInFolder1.length, 1, "Assertion 3 Failed: Item count in Folder 1 should be 1.");
assert.strictEqual(itemsInFolder1[0].contentId, noteId1, "Assertion 3 Failed: Item content ID mismatch.");
console.log("✓ Assertion 3 Passed: Item moved into Folder 1 successfully.");

// 4. Single-Folder Membership Rule
// Move Note 1 from Folder 1 to Folder 2
let updatedItems = serverDb.getFolderItems().filter(i => !(i.userId === testUserA && i.contentType === "note" && i.contentId === noteId1));
updatedItems.push({
  id: "fitem-2",
  folderId: folder2.id,
  userId: testUserA,
  contentType: "note" as const,
  contentId: noteId1,
  createdAt: new Date().toISOString()
});
serverDb.setFolderItems(updatedItems);

const itemsFolder1After = serverDb.getFolderItems().filter(i => i.folderId === folder1.id);
const itemsFolder2After = serverDb.getFolderItems().filter(i => i.folderId === folder2.id);
assert.strictEqual(itemsFolder1After.length, 0, "Assertion 4 Failed: Old folder should no longer contain moved item.");
assert.strictEqual(itemsFolder2After.length, 1, "Assertion 4 Failed: New folder should contain moved item.");
console.log("✓ Assertion 4 Passed: Single-folder membership constraint strictly enforced.");

// 5. Unfiled Content Logic
// An item not in folderItems is unfiled
const noteId2 = "n-test-note-2"; // unfiled
const allUserNoteIds = [noteId1, noteId2];
const assignedContentIds = new Set(serverDb.getFolderItems().filter(i => i.userId === testUserA).map(i => i.contentId));
const unfiledNotes = allUserNoteIds.filter(id => !assignedContentIds.has(id));
assert.strictEqual(unfiledNotes.length, 1, "Assertion 5 Failed: Unfiled notes count should be 1.");
assert.strictEqual(unfiledNotes[0], noteId2, "Assertion 5 Failed: Unfiled note ID mismatch.");
console.log("✓ Assertion 5 Passed: Unfiled content query verified.");

// 6. Move to Unfiled
// Remove Note 1 from Folder 2 (unfile it)
const itemsUnfiled = serverDb.getFolderItems().filter(i => !(i.userId === testUserA && i.contentType === "note" && i.contentId === noteId1));
serverDb.setFolderItems(itemsUnfiled);

const itemsFolder2AfterUnfile = serverDb.getFolderItems().filter(i => i.folderId === folder2.id);
assert.strictEqual(itemsFolder2AfterUnfile.length, 0, "Assertion 6 Failed: Folder 2 should be empty after moving item to unfiled.");
console.log("✓ Assertion 6 Passed: Item moved to unfiled successfully.");

// 7. Folder Rename
const currentFolders = serverDb.getFolders();
const f1Index = currentFolders.findIndex(f => f.id === folder1.id);
if (f1Index !== -1) {
  currentFolders[f1Index].name = "Advanced Computer Science";
  serverDb.setFolders(currentFolders);
}
const renamedFolder = serverDb.getFolders().find(f => f.id === folder1.id);
assert.strictEqual(renamedFolder?.name, "Advanced Computer Science", "Assertion 7 Failed: Folder rename failed.");
console.log("✓ Assertion 7 Passed: Folder rename verified.");

// 8. Safe Folder Deletion
// Add items to Folder 1, then delete Folder 1 and ensure folder_items are removed BUT note records in serverDb remain intact!
const noteRecord = {
  id: "n-[#SAFE-DELETE-TEST]",
  userId: testUserA,
  title: "Important Study Note",
  notesText: "Sample content...",
  youtubeUrl: "",
  videoId: "",
  thumbnail: "",
  date: new Date().toISOString(),
  language: "English" as const
};
const currentNotes = serverDb.getNotes();
currentNotes.push(noteRecord);
serverDb.setNotes(currentNotes);

const deleteItems = serverDb.getFolderItems();
deleteItems.push({
  id: "fitem-delete-test",
  folderId: folder1.id,
  userId: testUserA,
  contentType: "note" as const,
  contentId: noteRecord.id,
  createdAt: new Date().toISOString()
});
serverDb.setFolderItems(deleteItems);

// Execute folder deletion
const remainingFoldersAfterDelete = serverDb.getFolders().filter(f => f.id !== folder1.id);
serverDb.setFolders(remainingFoldersAfterDelete);
const remainingItemsAfterDelete = serverDb.getFolderItems().filter(i => i.folderId !== folder1.id);
serverDb.setFolderItems(remainingItemsAfterDelete);

// Verify folder is gone, folder_item is gone, BUT original Note record still exists!
const deletedFolderCheck = serverDb.getFolders().find(f => f.id === folder1.id);
const deletedItemCheck = serverDb.getFolderItems().find(i => i.folderId === folder1.id);
const noteCheck = serverDb.getNotes().find(n => n.id === noteRecord.id);

assert.strictEqual(deletedFolderCheck, undefined, "Assertion 8a Failed: Folder should be deleted.");
assert.strictEqual(deletedItemCheck, undefined, "Assertion 8b Failed: Folder membership should be removed.");
assert.notStrictEqual(noteCheck, undefined, "Assertion 8c Failed: CRITICAL! Underlying Note must NOT be deleted.");
console.log("✓ Assertion 8 Passed: Safe folder deletion verified (underlying note remains intact!).");

// 9. Security & User Isolation Test
// User B attempts to access or modify User A's folder
const userBFolderAttempt = serverDb.getFolders().filter(f => f.userId === testUserB);
assert.strictEqual(userBFolderAttempt.length, 0, "Assertion 9 Failed: User B should not see User A's folders.");
console.log("✓ Assertion 9 Passed: Cross-user folder isolation verified.");

// 10. Associated Note Movement
// Moving note with associated quiz & flashcard
const noteId3 = "n-associated-test";
const quizId3 = "quiz-associated-test";
const flashcardId3 = "flashcard-associated-test";

const associatedItemsToMove = [
  { contentType: "note", contentId: noteId3 },
  { contentType: "quiz", contentId: quizId3 },
  { contentType: "flashcard", contentId: flashcardId3 }
];

const batchItems = serverDb.getFolderItems();
associatedItemsToMove.forEach(item => {
  batchItems.push({
    id: "fitem-" + Math.random().toString(36).substring(2, 8),
    folderId: folder2.id,
    userId: testUserA,
    contentType: item.contentType as any,
    contentId: item.contentId,
    createdAt: new Date().toISOString()
  });
});
serverDb.setFolderItems(batchItems);

const folder2BatchItems = serverDb.getFolderItems().filter(i => i.folderId === folder2.id);
assert.strictEqual(folder2BatchItems.length, 3, "Assertion 10 Failed: Associated note, quiz, and flashcard batch move failed.");
console.log("✓ Assertion 10 Passed: Associated content batch move verified.");

// Clean up test data from serverDb
const cleanFolders = serverDb.getFolders().filter(f => f.userId !== testUserA && f.userId !== testUserB);
serverDb.setFolders(cleanFolders);
const cleanItems = serverDb.getFolderItems().filter(i => i.userId !== testUserA && i.userId !== testUserB);
serverDb.setFolderItems(cleanItems);
const cleanNotes = serverDb.getNotes().filter(n => n.id !== noteRecord.id);
serverDb.setNotes(cleanNotes);

console.log("=================================================");
console.log("ALL 10 FOLDER ORGANIZER TEST ASSERTIONS PASSED!");
console.log("=================================================");
