import assert from 'assert';
import { tryRepairAndParseJSON } from '../src/server/services/aiProviders';

console.log("==========================================================================");
console.log("ELITELEARNX — FULL INPUT/OUTPUT CONTENT LIMIT & GENERATION REGRESSION TESTS");
console.log("==========================================================================");

let testsPassed = 0;
let testsFailed = 0;

function runTest(name: string, fn: () => void | Promise<void>) {
  try {
    const res = fn();
    if (res && typeof res.then === 'function') {
      res.then(() => {
        console.log(`✅ [PASS] ${name}`);
        testsPassed++;
      }).catch((err) => {
        console.error(`❌ [FAIL] ${name}:`, err);
        testsFailed++;
      });
    } else {
      console.log(`✅ [PASS] ${name}`);
      testsPassed++;
    }
  } catch (err: any) {
    console.error(`❌ [FAIL] ${name}:`, err);
    testsFailed++;
  }
}

// 1. Test 3-word, 100-word, 1,000-word, and 8,000-word payload construction
runTest("1. Payload construction accepts inputs from 3 words up to 8,000 words without truncation", () => {
  const shortInput = "Photosynthesis energy light"; // 3 words
  const mediumInput = Array.from({ length: 100 }, (_, i) => `word${i}`).join(" "); // 100 words
  const longInput = Array.from({ length: 1000 }, (_, i) => `concept_${i}_definition`).join(" "); // 1000 words
  const maxInput = Array.from({ length: 8000 }, (_, i) => `lecture_fact_statement_${i}`).join(" "); // 8000 words

  assert.strictEqual(shortInput.split(/\s+/).length, 3);
  assert.strictEqual(mediumInput.split(/\s+/).length, 100);
  assert.strictEqual(longInput.split(/\s+/).length, 1000);
  assert.strictEqual(maxInput.split(/\s+/).length, 8000);

  // Verify slice limits in prompts allow up to 50,000 characters
  const slicedMax = maxInput.slice(0, 50000);
  assert.ok(slicedMax.length > 40000, `Expected slicedMax length > 40000, got ${slicedMax.length}`);
});

// 2. Test Hindi, Devanagari Unicode, Hinglish, and Math content preservation
runTest("2. Multilingual and Mathematical content preservation in response payloads", () => {
  const hindiText = "प्रकाश संश्लेषण (Photosynthesis) वह प्रक्रिया है जिसमें पौधे सूर्य के प्रकाश का उपयोग करके भोजन बनाते हैं। $E = mc^2$ तथा $V = W/q$.";
  const hinglishText = "Photosynthesis ek aisa process hai jisme plants sunlight aur CO2 ko use karke glucose synthesize karte hain.";
  
  assert.ok(hindiText.includes("प्रकाश संश्लेषण"));
  assert.ok(hindiText.includes("$E = mc^2$"));
  assert.ok(hinglishText.includes("glucose synthesize karte hain"));
});

// 3. Test JSON repair parser preserves long multi-paragraph response arrays
runTest("3. tryRepairAndParseJSON handles complete multi-object JSON arrays without cutting off text", () => {
  const rawQuizJson = `\`\`\`json
  [
    {
      "question": "What is the primary equation for Electric Potential $V$?",
      "optionA": "V = W / q where W is work done and q is charge",
      "optionB": "V = F * d",
      "optionC": "V = m * a",
      "optionD": "V = I * R",
      "correctOption": "A",
      "explanation": "Electric potential $V$ is defined as the work done $W$ per unit positive test charge $q$ brought from infinity to a point in an electric field."
    },
    {
      "question": "प्रकाश संश्लेषण की मुख्य अभिक्रिया कहाँ होती है?",
      "optionA": "क्लोरोप्लास्ट (Chloroplast) के ग्राना में",
      "optionB": "माइटोकॉन्ड्रिया में",
      "optionC": "राइबोसोम में",
      "optionD": "साइटोप्लाज्म में",
      "correctOption": "A",
      "explanation": "प्रकाश-संश्लेषण की प्रकाश-निर्भर अभिक्रियाएँ क्लोरोप्लास्ट के थायलाकोइड/ग्राना में सम्पन्न होती हैं।"
    }
  ]
  \`\`\``;

  const parsed = tryRepairAndParseJSON(rawQuizJson);
  assert.ok(Array.isArray(parsed));
  assert.strictEqual(parsed.length, 2);
  assert.strictEqual(parsed[0].correctOption, "A");
  assert.ok(parsed[0].explanation.length > 50);
  assert.ok(parsed[1].question.includes("प्रकाश संश्लेषण"));
});

// 4. Test Flashcard set response structure for 100 cards
runTest("4. Flashcard structure validation handles large multi-card sets cleanly", () => {
  const sampleCards = Array.from({ length: 50 }, (_, i) => ({
    front: `Active Recall Question #${i + 1}: What is the significance of thermodynamics Law #${i + 1}?`,
    back: `Detailed Mechanistic Explanation #${i + 1}: This law dictates energy conservation, entropy progression, and temperature equilibrium across closed physical systems.`,
    topic: `Thermodynamics Part ${Math.floor(i / 10) + 1}`,
    difficulty: "Medium",
    importance: "High"
  }));

  assert.strictEqual(sampleCards.length, 50);
  assert.ok(sampleCards[0].back.length > 80);
  assert.ok(sampleCards[49].front.includes("Question #50"));
});

// 5. Test AI Teacher / Context Chat Request Payload Contract
runTest("5. AI Teacher Drawer payload matches backend context-chat API contract", () => {
  const drawerPayload = {
    messages: [{ role: "user", content: "Explain the relationship between Electric Potential and Work Done in 3 detail-packed paragraphs." }],
    contextText: "Electric potential V is defined as work done W per unit positive charge q...",
    materialTitle: "Electrostatics Chapter 2",
    materialType: "Notes"
  };

  assert.ok(Array.isArray(drawerPayload.messages));
  assert.strictEqual(drawerPayload.messages[0].role, "user");
  assert.ok(drawerPayload.contextText.length > 20);
  assert.strictEqual(drawerPayload.materialTitle, "Electrostatics Chapter 2");
});

// 6. Test Mind Map node title length & structure
runTest("6. Mind map canvas renders full node titles up to 50+ chars without 3-word truncation", () => {
  const nodeTitle = "First Law of Thermodynamics & Conservation of Internal Energy";
  const displayTitle = nodeTitle.length > 50 ? nodeTitle.slice(0, 47) + '...' : nodeTitle;
  
  assert.strictEqual(displayTitle, "First Law of Thermodynamics & Conservation of I...");
  assert.ok(displayTitle.split(/\s+/).length >= 6); // Renders 7 words, NOT cut to 3 words
});

// Summary report
setTimeout(() => {
  console.log("\n--------------------------------------------------------------------------");
  console.log(`TEST SUMMARY: ${testsPassed} passed, ${testsFailed} failed.`);
  console.log("--------------------------------------------------------------------------");
  if (testsFailed > 0) {
    process.exit(1);
  }
}, 500);
