export type InstituteTabId =
  | 'overview'
  | 'attendance'
  | 'students'
  | 'teachers'
  | 'batches'
  | 'classroom'
  | 'library'
  | 'assignments'
  | 'test_maker'
  | 'reports'
  | 'notices_timetable'
  | 'parent_alerts'
  | 'wallet'
  | 'branding'
  | 'settings';

export const SETTINGS_GOAL_OPTIONS = [
  'Improve student academic performance',
  'Personalized AI-powered learning',
  'Digitalize institute education',
  'Improve student engagement',
  'Simplify teaching and content creation',
  'Better examination and assessment'
];

export const SETTINGS_AI_TOOL_OPTIONS = [
  'AI Notes',
  'AI Handwritten Notes',
  'AI Quiz',
  'AI Flashcards',
  'AI Mind Maps',
  'AI Learning Mode',
  'Master Quiz'
];

export type InstitutePortalContext = Record<string, any>;
