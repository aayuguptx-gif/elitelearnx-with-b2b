
async function testAI() {
  const noteId = "5a78913d-930a-4e92-a1ee-deb4e9e8e195"; // Example ID
  const token = localStorage.getItem('token') || '';

  console.log("--- Testing AI Teacher ---");
  const teacherRes = await fetch('/api/ai-teacher/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({
      messages: [{ role: 'user', content: "Teach me opportunity cost step by step with a simple example." }],
      mode: 'explain'
    })
  });
  console.log("Teacher Response:", await teacherRes.json());

  console.log("--- Testing Ask AI ---");
  const askAIRes = await fetch('/api/context-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({
      messages: [{ role: 'user', content: "What does opportunity cost mean in this note?" }],
      contextText: "Opportunity cost is the loss of potential gain from other alternatives when one alternative is chosen.",
      materialTitle: "Economics 101"
    })
  });
  console.log("Ask AI Response:", await askAIRes.json());

  console.log("--- Testing Ask AI for a Hint ---");
  const hintRes = await fetch('/api/context-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({
      messages: [{ role: 'user', content: "Can you give me a hint or explain this quiz question without giving away the direct answer? Question: 'What is the opportunity cost?' Options: A) Cost of A, B) Cost of B, C) Cost of C, D) Cost of D" }],
      contextText: "Opportunity cost is the loss of potential gain from other alternatives when one alternative is chosen.",
      materialTitle: "Economics 101 Quiz"
    })
  });
  console.log("Hint Response:", await hintRes.json());
}

testAI().catch(console.error);
