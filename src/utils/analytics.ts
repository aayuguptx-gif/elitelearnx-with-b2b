// Dynamic Event Analytics Logger representing Premium Tracking mechanics
export function trackAnalyticsEvent(eventName: 'guest_note_generated' | 'guest_credit_used' | 'guest_limit_reached' | 'signup_bonus_granted' | 'signup_from_guest_popup', metadata?: any) {
  let currentLogs = [];
  try {
    currentLogs = JSON.parse(localStorage.getItem('analytics_history') || '[]');
  } catch (e) {
    console.error("Failed to parse analytics_history:", e);
  }
  const timestamp = new Date().toISOString();
  
  const eventLog = {
    event: eventName,
    timestamp,
    data: metadata || {}
  };
  
  currentLogs.push(eventLog);
  localStorage.setItem('analytics_history', JSON.stringify(currentLogs));
  console.log(`%c[Analytics Activity] ${eventName.toUpperCase()}`, 'color: #9333ea; font-weight: bold;', eventLog);
}
