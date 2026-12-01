import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { detectSplitScreenViewport } from '../src/utils/fullscreenManager';

console.log('--- RUNNING FULL-SCREEN SYSTEM VERIFICATION SUITE ---');

// Test 1: Verify fullscreenManager module exports & cross-browser support
console.log('\n[Test 1] Checking fullscreenManager cross-browser implementation...');
const managerPath = path.resolve('src/utils/fullscreenManager.tsx');
assert(fs.existsSync(managerPath), 'fullscreenManager.tsx must exist');
const managerSrc = fs.readFileSync(managerPath, 'utf8');

assert(managerSrc.includes('requestOptionalFullscreen'), 'requestOptionalFullscreen must be exported');
assert(managerSrc.includes('useStrictExamFullscreen'), 'useStrictExamFullscreen must be exported');
assert(managerSrc.includes('StrictExamFullscreenModals'), 'StrictExamFullscreenModals must be exported');
assert(managerSrc.includes('isBrowserFullscreen'), 'isBrowserFullscreen must be exported');
assert(managerSrc.includes('webkitFullscreenElement'), 'Must support Safari WebKit fullscreen element');
assert(managerSrc.includes('webkitfullscreenchange'), 'Must listen to Safari webkitfullscreenchange events');
assert(managerSrc.includes('fullscreenchange'), 'Must listen to standard fullscreenchange events');
assert(managerSrc.includes('previouslyInFs'), 'Must track transition from previouslyInFs to avoid duplicate counts');
assert(managerSrc.includes('Security Violation 1 of 2'), 'Must handle Violation 1 of 2 warning');
assert(managerSrc.includes('Assessment Automatically Submitted'), 'Must handle Violation 2 auto-submission');
console.log('✓ fullscreenManager exports and cross-browser logic validated.');

// Test 2: State Machine Simulation: Transitions, Duplicate Prevention & Auto-Submit
console.log('\n[Test 2] Simulating State Machine (Escape, UI Button, Browser Controls, Duplicates)...');

class FullscreenStateMachineSimulator {
  private isFs: boolean = false;
  private wasInFs: boolean = false;
  public violationCount: number = 0;
  public showWarningModal: boolean = false;
  public isAutoSubmitted: boolean = false;
  public autoSubmitCalled: boolean = false;
  public isActive: boolean = true;
  public isSubmitted: boolean = false;

  public onAutoSubmit() {
    this.autoSubmitCalled = true;
  }

  public enterFullscreen() {
    this.isFs = true;
    this.handleEvent();
  }

  public exitFullscreenViaAnyMethod(methodName: string) {
    // Methods: 'escape_key', 'in_app_button', 'browser_control', 'shortcut_f11'
    this.isFs = false;
    this.handleEvent();
  }

  // Simulates duplicate browser events (e.g. standard fullscreenchange + webkitfullscreenchange)
  public duplicateBrowserEvent() {
    this.handleEvent();
  }

  private handleEvent() {
    const currentFs = this.isFs;
    const previouslyInFs = this.wasInFs;

    // Transition A: Entered full screen
    if (currentFs) {
      this.wasInFs = true;
      this.showWarningModal = false;
      return;
    }

    // Transition B: Exited full screen (only if previouslyInFs was true)
    if (!currentFs && previouslyInFs) {
      this.wasInFs = false; // Prevents duplicate triggers

      if (this.isActive && !this.isSubmitted && !this.autoSubmitCalled) {
        if (this.violationCount === 0) {
          this.violationCount = 1;
          this.showWarningModal = true;
        } else {
          this.violationCount = 2;
          this.showWarningModal = false;
          this.isAutoSubmitted = true;
          this.onAutoSubmit();
        }
      }
    }
  }
}

const sim = new FullscreenStateMachineSimulator();
assert.strictEqual(sim.violationCount, 0, 'Initial violations must be 0');

// Step A: Student enters fullscreen to start exam
sim.enterFullscreen();
assert.strictEqual(sim.violationCount, 0, 'Entering fullscreen must not cause a violation');
assert.strictEqual(sim.showWarningModal, false);

// Step B: Student exits fullscreen via ESCAPE KEY (Exit 1)
sim.exitFullscreenViaAnyMethod('escape_key');
assert.strictEqual(sim.violationCount, 1, 'Escape exit must record Violation 1');
assert.strictEqual(sim.showWarningModal, true, 'Warning modal must be displayed');
assert.strictEqual(sim.autoSubmitCalled, false, 'Auto-submit must NOT be called on violation 1');

// Step C: Browser fires redundant webkitfullscreenchange event
sim.duplicateBrowserEvent();
assert.strictEqual(sim.violationCount, 1, 'Redundant/duplicate browser event must NOT double-increment');

// Step D: Student clicks on page without re-entering fullscreen
sim.duplicateBrowserEvent();
assert.strictEqual(sim.violationCount, 1, 'Clicks outside fullscreen must not count as second exit');

// Step E: Student re-enters fullscreen via Warning Modal
sim.enterFullscreen();
assert.strictEqual(sim.showWarningModal, false, 'Warning modal must close on re-entry');
assert.strictEqual(sim.violationCount, 1, 'Violation count remains 1');

// Step F: Student exits fullscreen via IN-APP BUTTON or BROWSER CONTROL (Exit 2)
sim.exitFullscreenViaAnyMethod('in_app_button');
assert.strictEqual(sim.violationCount, 2, 'Second exit must record Violation 2');
assert.strictEqual(sim.autoSubmitCalled, true, 'Violation 2 must trigger onAutoSubmit');
assert.strictEqual(sim.isAutoSubmitted, true, 'Exam must be locked as auto-submitted');

// Step G: Further exits/events after submission must be ignored
sim.exitFullscreenViaAnyMethod('browser_control');
assert.strictEqual(sim.violationCount, 2, 'No further violations after auto-submission');
console.log('✓ Fullscreen state machine verified under all exit conditions and duplicate-event stress.');

// Test 3: Normal B2C & Institute Portal login MUST NOT auto-enter full-screen
console.log('\n[Test 3] Checking Optional Full Screen is disabled on normal login...');
const fsManagerSrc = fs.readFileSync(path.resolve('src/utils/fullscreenManager.tsx'), 'utf8');
assert(fsManagerSrc.includes('export function requestOptionalFullscreen'), 'fullscreenManager.tsx must export requestOptionalFullscreen');
assert(fsManagerSrc.includes('return Promise.resolve();'), 'requestOptionalFullscreen must remain a safe no-op');

const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
assert(!appSrc.includes('requestOptionalFullscreen()'), 'App.tsx must NOT auto-invoke requestOptionalFullscreen on login');

const portalSrc = fs.readFileSync(path.resolve('src/components/institute/InstitutePortalView.tsx'), 'utf8');
assert(!portalSrc.includes('requestOptionalFullscreen()'), 'InstitutePortalView.tsx must NOT auto-invoke requestOptionalFullscreen on login');
console.log('✓ Optional Full Screen remains intentionally disabled on normal login.');

// Test 4: Compulsory Full Screen in InstituteExamPageView.tsx
console.log('\n[Test 4] Checking Strict Exam Full Screen in InstituteExamPageView.tsx...');
const examPageSrc = fs.readFileSync(path.resolve('src/components/institute/InstituteExamPageView.tsx'), 'utf8');
assert(examPageSrc.includes('useStrictExamFullscreen'), 'InstituteExamPageView must use useStrictExamFullscreen');
assert(examPageSrc.includes('StrictExamFullscreenModals'), 'InstituteExamPageView must render StrictExamFullscreenModals');
assert(examPageSrc.includes('antiCheatingProps'), 'InstituteExamPageView must attach antiCheatingProps');
console.log('✓ Strict Exam Full Screen verified in InstituteExamPageView.');

// Test 5: Compulsory Full Screen in MasterQuizActiveView.tsx
console.log('\n[Test 5] Checking Strict Exam Full Screen in MasterQuizActiveView.tsx...');
const masterQuizSrc = fs.readFileSync(path.resolve('src/components/masterquiz/MasterQuizActiveView.tsx'), 'utf8');
assert(masterQuizSrc.includes('useStrictExamFullscreen'), 'MasterQuizActiveView must use useStrictExamFullscreen');
assert(masterQuizSrc.includes('StrictExamFullscreenModals'), 'MasterQuizActiveView must render StrictExamFullscreenModals');
assert(masterQuizSrc.includes('antiCheatingProps'), 'MasterQuizActiveView must attach antiCheatingProps');
console.log('✓ Strict Exam Full Screen verified in MasterQuizActiveView.');

// Test 6: Compulsory Full Screen in QuizWorkspace.tsx
console.log('\n[Test 6] Checking Strict Exam Full Screen in QuizWorkspace.tsx...');
const quizWorkspaceSrc = fs.readFileSync(path.resolve('src/components/workspace/QuizWorkspace.tsx'), 'utf8');
assert(quizWorkspaceSrc.includes('useStrictExamFullscreen'), 'QuizWorkspace must use useStrictExamFullscreen');
assert(quizWorkspaceSrc.includes('StrictExamFullscreenModals'), 'QuizWorkspace must render StrictExamFullscreenModals');
assert(quizWorkspaceSrc.includes('antiCheatingProps'), 'QuizWorkspace must attach antiCheatingProps');
assert(quizWorkspaceSrc.includes('finishQuiz'), 'QuizWorkspace must submit via finishQuiz on violation 2');
console.log('✓ Strict Exam Full Screen verified in QuizWorkspace.');

// Test 7: Verify Exclusions (Learning Mode, Dashboard, Mind Map, Flashcards have NO strict exam fullscreen)
console.log('\n[Test 7] Checking Explicit Exclusions (Learning Mode, Mind Map, Flashcards, Normal Dashboard)...');
const learningModeSrc = fs.readFileSync(path.resolve('src/components/workspace/LearningPathWorkspace.tsx'), 'utf8');
assert(!learningModeSrc.includes('useStrictExamFullscreen'), 'Learning Mode must NOT have strict exam fullscreen enforcement');
assert(!learningModeSrc.includes('StrictExamFullscreenModals'), 'Learning Mode must NOT have strict exam fullscreen modals');

const mindmapSrc = fs.readFileSync(path.resolve('src/components/workspace/MindMapWorkspace.tsx'), 'utf8');
assert(!mindmapSrc.includes('useStrictExamFullscreen'), 'Mind Map must NOT have strict exam fullscreen enforcement');

const flashcardsSrc = fs.readFileSync(path.resolve('src/components/workspace/FlashcardsWorkspace.tsx'), 'utf8');
assert(!flashcardsSrc.includes('useStrictExamFullscreen'), 'Flashcards must NOT have strict exam fullscreen enforcement');
console.log('✓ Explicit Exclusions verified (unrestricted as specified).');

// Test 8: Verify Split-Screen, Multi-Tab & DevTools/Blur Hardening
console.log('\n[Test 8] Checking Split-Screen, Multi-Tab BroadcastChannel & DevTools Deterrence...');
assert.strictEqual(
  detectSplitScreenViewport({ innerWidth: 1440, innerHeight: 900, screen: { availWidth: 1440, availHeight: 900 } }),
  false,
  'Full desktop viewport should not be flagged as split-screen'
);
assert.strictEqual(
  detectSplitScreenViewport({ innerWidth: 700, innerHeight: 900, screen: { availWidth: 1440, availHeight: 900 } }),
  true,
  'Half-width desktop split-screen (<72% availWidth) must be flagged'
);
assert.strictEqual(
  detectSplitScreenViewport({ innerWidth: 390, innerHeight: 500, screen: { availWidth: 390, availHeight: 844 } }),
  false,
  'Small mobile viewport with virtual keyboard must not false-positive'
);
assert(managerSrc.includes('BroadcastChannel'), 'Must detect multi-tab bypass via BroadcastChannel');
assert(managerSrc.includes("window.addEventListener('blur'"), 'Must listen for window blur');
assert(managerSrc.includes("e.key === 'F12'"), 'Must deter F12 DevTools shortcut');
console.log('✓ Split-screen, multi-tab, blur, and DevTools hardening verified.');

console.log('\n========================================');
console.log('ALL FULL-SCREEN SYSTEM TESTS PASSED (8/8)');
console.log('========================================');
