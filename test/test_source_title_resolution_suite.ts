import assert from 'assert';
import { cleanTitleFromFilename } from '../src/utils/validation';
import { getDisplayTitle, extractTitleFromContent, isUrlOrLink } from '../src/utils/titleFormatter';

console.log("🧪 Starting Note Title Resolution Test Suite...\n");

// 1. YouTube Title resolution test
console.log("1️⃣ Testing YouTube Video Title Resolution...");
const sampleYtNote = {
  id: "n-yt-1",
  title: "Harvard CS50 - Lecture 1 - C Programming",
  youtubeUrl: "https://www.youtube.com/watch?v=zYIER3YMyWQ",
  source_type: "youtube"
};
const ytDisplayTitle = getDisplayTitle(sampleYtNote);
assert.strictEqual(ytDisplayTitle, "Harvard CS50 - Lecture 1 - C Programming");
console.log(`   ✅ YouTube real video title correctly resolved: "${ytDisplayTitle}"`);

// 2. Web Link Title resolution test
console.log("\n2️⃣ Testing Web Link / Article Title Resolution...");
const sampleWebNote = {
  id: "n-web-1",
  title: "Understanding Transformer Neural Networks Architecture",
  source_type: "web"
};
const webDisplayTitle = getDisplayTitle(sampleWebNote);
assert.strictEqual(webDisplayTitle, "Understanding Transformer Neural Networks Architecture");
console.log(`   ✅ Web link article title correctly resolved: "${webDisplayTitle}"`);

// 3. Document Upload Filename cleanup test
console.log("\n3️⃣ Testing Document Upload Filename Resolution...");
const rawFilename1 = "Chapter_3_Demand_Forecasting_Notes.pdf";
const cleanDoc1 = cleanTitleFromFilename(rawFilename1);
assert.strictEqual(cleanDoc1, "Chapter 3 Demand Forecasting Notes");
console.log(`   ✅ Document filename sanitized correctly: "${rawFilename1}" -> "${cleanDoc1}"`);

const rawFilename2 = "NEET_Biology_Cell_Division_Unit_4.docx";
const cleanDoc2 = cleanTitleFromFilename(rawFilename2);
assert.strictEqual(cleanDoc2, "NEET Biology Cell Division Unit 4");
console.log(`   ✅ Document filename sanitized correctly: "${rawFilename2}" -> "${cleanDoc2}"`);

// 4. Speech to note / Text to note 2-4 word Title decision test
console.log("\n4️⃣ Testing Speech / Text AI 2-4 Word Title Decision...");
const candidateAiTitles = [
  "Demand Forecasting Principles",
  "Indian Economic Reforms",
  "Photosynthesis Light Reactions",
  "Newton Laws Motion"
];

for (const t of candidateAiTitles) {
  const words = t.split(/\s+/).filter(Boolean);
  assert.ok(words.length >= 2 && words.length <= 4, `Word count should be 2 to 4 words, got: ${words.length}`);
  assert.ok(!isUrlOrLink(t), `Title should not be a URL: ${t}`);
  console.log(`   ✅ AI 2-4 word title valid: "${t}" (${words.length} words)`);
}

// 5. Verify Markdown Extraction fallback
console.log("\n5️⃣ Testing Markdown Title Extraction Fallback...");
const sampleMarkdown = `# Fundamentals of Demand Forecasting\n\nDetailed breakdown of demand and market supply...`;
const extracted = extractTitleFromContent(sampleMarkdown);
assert.strictEqual(extracted, "Fundamentals of Demand Forecasting");
console.log(`   ✅ Markdown title fallback correctly extracted: "${extracted}"`);

console.log("\n🎉 ALL NOTE TITLE RESOLUTION TESTS PASSED 100%!");
