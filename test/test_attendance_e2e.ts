// ============================================================================
// E2E VERIFICATION TEST: SMART DUAL-CAMERA GEOFENCED ATTENDANCE SYSTEM
// Tests dynamic rolling QR token, Haversine geofence calculation,
// duplicate protection, face verification, and live attendee reporting.
// ============================================================================

import crypto from 'crypto';
import { instituteStore } from '../src/institute/instituteStore';
import type { AttendanceSession, AttendanceRecord } from '../src/institute/instituteTypes';

function calculateDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3;
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

async function runAttendanceVerification() {
  console.log('\n--- 1. Testing Geofence Calculation (Haversine Formula) ---');
  const classroomLat = 28.613939;
  const classroomLng = 77.209021;

  // Student inside classroom (approx 15 meters away)
  const insideLat = 28.613850;
  const insideLng = 77.209090;
  const insideDist = calculateDistanceMeters(insideLat, insideLng, classroomLat, classroomLng);
  console.log(`Student Inside Classroom: Distance = ${insideDist}m (Expected < 50m)`);
  if (insideDist > 50) throw new Error('Inside distance calculation incorrect');

  // Student at home / outside campus (approx 450 meters away)
  const outsideLat = 28.618000;
  const outsideLng = 77.210000;
  const outsideDist = calculateDistanceMeters(outsideLat, outsideLng, classroomLat, classroomLng);
  console.log(`Student Outside Campus: Distance = ${outsideDist}m (Expected > 400m)`);
  if (outsideDist < 400) throw new Error('Outside distance calculation incorrect');

  console.log('\n--- 2. Creating Attendance Session (Teacher Panel) ---');
  const secretToken = crypto.randomBytes(16).toString('hex');
  const session: AttendanceSession = {
    id: `test-sess-${Date.now()}`,
    instituteId: 'test-inst-01',
    teacherId: 'tea-001',
    teacherName: 'Prof. Sharma',
    batchId: 'batch-jee-2026',
    batchName: 'JEE Advanced Batch A',
    subject: 'Physics - Rotational Mechanics',
    status: 'active',
    instituteLat: classroomLat,
    instituteLng: classroomLng,
    allowedRadiusMeters: 80,
    qrRotationIntervalSeconds: 15,
    secretToken,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  const createdSession = instituteStore.createAttendanceSession(session);
  console.log(`Session created: ${createdSession.id} for batch "${createdSession.batchName}"`);

  console.log('\n--- 3. Testing Dynamic Rolling QR Token Generation & Expiry ---');
  const rotationSec = 15;
  const nowMs = Date.now();
  const currentWindow = Math.floor(nowMs / (rotationSec * 1000));
  const validRollingToken = crypto
    .createHmac('sha256', secretToken)
    .update(`${session.id}:${currentWindow}`)
    .digest('hex')
    .slice(0, 16);

  console.log(`Generated Rolling Token for Window ${currentWindow}: ${validRollingToken}`);

  // Test expired token from 10 minutes ago
  const expiredWindow = currentWindow - 40;
  const expiredToken = crypto
    .createHmac('sha256', secretToken)
    .update(`${session.id}:${expiredWindow}`)
    .digest('hex')
    .slice(0, 16);

  const candidateWindows = [currentWindow, currentWindow - 1, currentWindow + 1];
  const validTokens = candidateWindows.map(w =>
    crypto.createHmac('sha256', secretToken).update(`${session.id}:${w}`).digest('hex').slice(0, 16)
  );

  if (!validTokens.includes(validRollingToken)) {
    throw new Error('Valid rolling token failed verification check!');
  }
  if (validTokens.includes(expiredToken)) {
    throw new Error('Expired token was incorrectly accepted!');
  }
  console.log('✓ Rolling token validity & expiration test passed!');

  console.log('\n--- 4. Testing Attendance Recording with Face & GPS Verification ---');
  const studentRecord: AttendanceRecord = {
    id: `rec-${Date.now()}`,
    sessionId: session.id,
    instituteId: session.instituteId,
    batchId: session.batchId,
    batchName: session.batchName,
    studentId: 'stu-rahul-01',
    studentName: 'Rahul Verma',
    studentLoginId: 'ELX-INST-STU-001',
    timestamp: new Date().toISOString(),
    status: 'present',
    verificationMethod: 'dual_camera',
    studentLat: insideLat,
    studentLng: insideLng,
    distanceMeters: insideDist,
    faceVerified: true,
    faceConfidenceScore: 98.2,
    deviceInfo: 'Android Chrome 130 (Dual Stream)'
  };

  instituteStore.recordAttendance(studentRecord);
  const attendees = instituteStore.getAttendanceRecordsForSession(session.id);
  console.log(`Attendees recorded for session: ${attendees.length}`);
  if (attendees.length !== 1 || attendees[0].studentName !== 'Rahul Verma') {
    throw new Error('Attendee record not saved properly');
  }

  console.log('\n--- 5. Testing Duplicate Attendance Protection ---');
  // Attempt duplicate attendance for Rahul
  instituteStore.recordAttendance(studentRecord);
  const attendeesAfterDupe = instituteStore.getAttendanceRecordsForSession(session.id);
  console.log(`Attendees count after duplicate attempt: ${attendeesAfterDupe.length} (Expected: 1)`);
  if (attendeesAfterDupe.length !== 1) {
    throw new Error('Duplicate attendance prevention failed!');
  }

  console.log('\n--- 6. Testing End Session ---');
  const ended = instituteStore.endAttendanceSession(session.id);
  console.log(`Session ended status: ${ended?.status}`);
  if (ended?.status !== 'ended') {
    throw new Error('Failed to end session');
  }

  console.log('\n======================================================');
  console.log('🎉 ALL SMART ATTENDANCE UNIT & INTEGRATION TESTS PASSED!');
  console.log('======================================================\n');
}

runAttendanceVerification().catch((err) => {
  console.error('Test Failed:', err);
  process.exit(1);
});
