export type MasterQuizQuestionCount = 25 | 50;
export type MasterQuizSourceMode = 'folder' | 'multiple_notes';
export type MasterQuizRoomType = 'instant' | 'scheduled';
export type MasterQuizRoomStatus = 'CREATED' | 'WAITING' | 'READY' | 'IN_PROGRESS' | 'COMPLETED' | 'EXPIRED';

export interface MasterQuizQuestion {
  id: number;
  question: string;
  options: string[];
  correctAnswer?: string; // Strip on client before submission
  explanation?: string;
  topic?: string;
}

export interface MasterQuizParticipant {
  userId: string;
  displayName: string;
  joinedAt: string;
  status: 'JOINED' | 'SUBMITTED' | 'DISCONNECTED';
  score?: number;
  correctCount?: number;
  incorrectCount?: number;
  accuracy?: number;
  completionTimeSeconds?: number;
  submittedAt?: string;
  rank?: number;
}

export interface TopicPerformance {
  topic: string;
  correct: number;
  total: number;
  percentage: number;
}

export interface MasterQuizResult {
  userId: string;
  displayName: string;
  roomCode?: string;
  totalQuestions: number;
  score: number;
  correctCount: number;
  incorrectCount: number;
  accuracy: number;
  completionTimeSeconds: number;
  submittedAt: string;
  topicPerformance: TopicPerformance[];
  weakTopics: string[];
  questionReview: {
    questionId: number;
    question: string;
    options: string[];
    userAnswer: string;
    correctAnswer: string;
    isCorrect: boolean;
    explanation: string;
    topic: string;
  }[];
  rank?: number;
  totalParticipants?: number;
}

export interface MasterQuizRoom {
  code: string;
  hostUserId: string;
  hostName: string;
  title: string;
  roomType: MasterQuizRoomType;
  questionCount: MasterQuizQuestionCount;
  noteIds: string[];
  sourceNoteTitles: string[];
  scheduledStartTime?: string;
  status: MasterQuizRoomStatus;
  participants: MasterQuizParticipant[];
  createdAt: string;
  joiningUrl: string;
  startedAt?: string;
  completedAt?: string;
  questions?: MasterQuizQuestion[];
}

export interface IndividualQuizPayload {
  sourceMode: MasterQuizSourceMode;
  folderId?: string;
  folderName?: string;
  selectedNoteIds: string[];
  selectedNoteTitles: string[];
  questionCount: MasterQuizQuestionCount;
}

export interface CreateRoomPayload {
  title?: string;
  roomType: MasterQuizRoomType;
  scheduledStartTime?: string; // ISO string if scheduled
  sourceMode: MasterQuizSourceMode;
  folderId?: string;
  folderName?: string;
  selectedNoteIds: string[];
  selectedNoteTitles: string[];
  questionCount: MasterQuizQuestionCount;
}

export interface LeaderboardEntry {
  rank: number;
  userId?: string;
  isCurrentUser?: boolean;
  displayName: string;
  score: number;
  correctCount: number;
  incorrectCount: number;
  accuracy: number;
  completionTimeSeconds: number;
  submittedAt: string;
}

export type MasterQuizComputedStatus = 'Upcoming' | 'Live' | 'Completed' | 'Expired';

export interface MasterQuizHistoryRoom {
  id?: string;
  code: string;
  title: string;
  roomType: MasterQuizRoomType;
  questionCount: MasterQuizQuestionCount;
  hostUserId: string;
  hostName: string;
  scheduledStartTime?: string;
  status: MasterQuizRoomStatus;
  computedStatus: MasterQuizComputedStatus;
  participantCount: number;
  createdAt: string;
  joinedAt?: string;
  joiningUrl: string;
  startedAt?: string;
  completedAt?: string;
  sourceNoteTitles?: string[];
}

export interface RoomHistoryResponse {
  success: boolean;
  rooms: MasterQuizHistoryRoom[];
  totalCount: number;
  page: number;
  limit: number;
}

export interface RoomDetailsParticipant {
  displayName: string;
  joinedAt: string;
  status: string;
}

export interface RoomDetailsResponse {
  success: boolean;
  room: MasterQuizHistoryRoom;
  participants: RoomDetailsParticipant[];
}
