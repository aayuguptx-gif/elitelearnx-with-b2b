import React, { useState, useEffect } from 'react';
import { User } from '../../types';
import { 
  MasterQuizRoom, 
  MasterQuizResult, 
  IndividualQuizPayload, 
  CreateRoomPayload,
  MasterQuizQuestion,
  LeaderboardEntry
} from './MasterQuizTypes';
import { masterQuizAdapter } from './MasterQuizPersistenceAdapter';

import MasterQuizLandingView from './MasterQuizLandingView';
import IndividualQuizConfigView from './IndividualQuizConfigView';
import CreateRoomConfigView from './CreateRoomConfigView';
import RoomLobbyView from './RoomLobbyView';
import MasterQuizActiveView from './MasterQuizActiveView';
import MasterQuizResultsView from './MasterQuizResultsView';
import RoomHistoryView from './RoomHistoryView';

type ViewMode = 'landing' | 'config-individual' | 'config-room' | 'lobby' | 'active-quiz' | 'results' | 'history';

interface MasterQuizViewProps {
  user: User;
  onBackToHome: () => void;
  initialRoomCode?: string;
}

export default function MasterQuizView({
  user,
  onBackToHome,
  initialRoomCode
}: MasterQuizViewProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('landing');
  const [activeRoom, setActiveRoom] = useState<MasterQuizRoom | null>(null);
  const [activeQuestions, setActiveQuestions] = useState<MasterQuizQuestion[]>([]);
  const [activeQuizTitle, setActiveQuizTitle] = useState('Master Quiz');
  const [quizResult, setQuizResult] = useState<MasterQuizResult | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Auto-join room if initialRoomCode is passed via URL parameter
  useEffect(() => {
    if (initialRoomCode) {
      handleJoinRoom(initialRoomCode, user.name || user.email?.split('@')[0] || 'Student');
    }
  }, [initialRoomCode]);

  // Handle starting individual quiz
  const handleStartIndividualQuiz = async (payload: IndividualQuizPayload) => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const generated = await masterQuizAdapter.generateIndividualQuiz(payload);
      setActiveQuestions(generated.questions || []);
      setActiveQuizTitle(generated.title || 'Individual Master Quiz');
      setActiveRoom(null);
      setViewMode('active-quiz');
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to generate Individual Quiz');
      alert(err.message || 'Failed to generate Individual Quiz');
    } finally {
      setIsLoading(false);
    }
  };

  // Handle creating room
  const handleCreateRoom = async (payload: CreateRoomPayload) => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const room = await masterQuizAdapter.createRoom(payload);
      setActiveRoom(room);
      setActiveQuizTitle(room.title);
      try {
        sessionStorage.setItem('active_master_quiz_room', room.code);
        window.history.replaceState({}, '', `/?room=${room.code}`);
      } catch (_) {}
      setViewMode('lobby');
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to create room');
      alert(err.message || 'Failed to create room');
    } finally {
      setIsLoading(false);
    }
  };

  // Handle joining room
  const handleJoinRoom = async (code: string, displayName: string) => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const room = await masterQuizAdapter.joinRoom(code, displayName);
      setActiveRoom(room);
      setActiveQuizTitle(room.title);

      try {
        sessionStorage.removeItem('pending_master_quiz_room');
        sessionStorage.setItem('active_master_quiz_room', room.code);
        window.history.replaceState({}, '', `/?room=${room.code}`);
      } catch (_) {}

      if (room.status === 'IN_PROGRESS' && room.questions && room.questions.length > 0) {
        setActiveQuestions(room.questions);
        setViewMode('active-quiz');
      } else {
        setViewMode('lobby');
      }
    } catch (err: any) {
      const msg = err.message || 'Failed to join room. Room not found or code expired.';
      setErrorMsg(msg);
      setViewMode('landing');
      try {
        sessionStorage.removeItem('pending_master_quiz_room');
      } catch (_) {}
    } finally {
      setIsLoading(false);
    }
  };

  // Poll/refresh room state in lobby or active quiz
  const handleRefreshRoomState = async () => {
    if (!activeRoom) return;
    try {
      const updated = await masterQuizAdapter.getRoomState(activeRoom.code);
      setActiveRoom(updated);

      if (updated.status === 'IN_PROGRESS' && viewMode === 'lobby' && updated.questions && updated.questions.length > 0) {
        setActiveQuestions(updated.questions);
        setViewMode('active-quiz');
      }
    } catch (err) {
      console.warn('Room refresh error:', err);
    }
  };

  // Host starts quiz from lobby
  const handleHostStartQuiz = async () => {
    if (!activeRoom) return;
    setIsLoading(true);
    try {
      const updated = await masterQuizAdapter.startRoom(activeRoom.code);
      setActiveRoom(updated);
      setActiveQuestions(updated.questions || []);
      setViewMode('active-quiz');
    } catch (err: any) {
      alert(err.message || 'Failed to start quiz');
    } finally {
      setIsLoading(false);
    }
  };

  // Submit quiz answers (Individual or Room)
  const handleSubmitQuiz = async (answers: Record<number, string>, completionTimeSeconds: number) => {
    setIsLoading(true);
    try {
      const roomCode = activeRoom ? activeRoom.code : 'individual';
      const result = await masterQuizAdapter.submitQuiz(roomCode, answers, completionTimeSeconds, activeQuestions);
      setQuizResult(result);

      if (activeRoom) {
        const lb = await masterQuizAdapter.getLeaderboard(activeRoom.code);
        setLeaderboard(lb);
      } else {
        setLeaderboard([]);
      }

      setViewMode('results');
    } catch (err: any) {
      alert(err.message || 'Failed to submit quiz');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F2E9] text-[#222222] dark:bg-[#222222] dark:text-[#F7F2E9] font-sans antialiased selection:bg-[#E9DFFF]">
      {viewMode === 'landing' && (
        <MasterQuizLandingView
          user={user}
          onBack={onBackToHome}
          onSelectIndividual={() => setViewMode('config-individual')}
          onSelectCreateRoom={() => setViewMode('config-room')}
          onJoinRoom={handleJoinRoom}
          onOpenHistory={() => setViewMode('history')}
          isLoadingJoin={isLoading}
          externalError={errorMsg}
        />
      )}

      {viewMode === 'history' && (
        <RoomHistoryView
          user={user}
          onBack={() => setViewMode('landing')}
          onCreateRoomRedirect={() => setViewMode('config-room')}
          onJoinRoomRedirect={() => setViewMode('landing')}
          onOpenLobby={(code) => handleJoinRoom(code, user.name || user.email?.split('@')[0] || 'Student')}
        />
      )}

      {viewMode === 'config-individual' && (
        <IndividualQuizConfigView
          user={user}
          onBack={() => setViewMode('landing')}
          onStartQuiz={handleStartIndividualQuiz}
          isLoading={isLoading}
        />
      )}

      {viewMode === 'config-room' && (
        <CreateRoomConfigView
          user={user}
          onBack={() => setViewMode('landing')}
          onCreateRoom={handleCreateRoom}
          isLoading={isLoading}
        />
      )}

      {viewMode === 'lobby' && activeRoom && (
        <RoomLobbyView
          room={activeRoom}
          user={user}
          onStartQuiz={handleHostStartQuiz}
          onRefreshRoomState={handleRefreshRoomState}
          onLeaveRoom={() => {
            try {
              sessionStorage.removeItem('active_master_quiz_room');
              sessionStorage.removeItem('pending_master_quiz_room');
              window.history.replaceState({}, '', '/master-quiz');
            } catch (_) {}
            setActiveRoom(null);
            setViewMode('landing');
          }}
          isLoading={isLoading}
        />
      )}

      {viewMode === 'active-quiz' && (
        <MasterQuizActiveView
          quizTitle={activeQuizTitle}
          questions={activeQuestions}
          onSubmit={handleSubmitQuiz}
          isSubmitting={isLoading}
        />
      )}

      {viewMode === 'results' && quizResult && (
        <MasterQuizResultsView
          result={quizResult}
          leaderboard={leaderboard}
          roomTitle={activeQuizTitle}
          roomCode={activeRoom?.code}
          onDone={() => {
            try {
              sessionStorage.removeItem('active_master_quiz_room');
              sessionStorage.removeItem('pending_master_quiz_room');
              window.history.replaceState({}, '', '/master-quiz');
            } catch (_) {}
            setActiveRoom(null);
            setViewMode('landing');
          }}
          isHost={activeRoom ? activeRoom.hostUserId === user.id : true}
        />
      )}
    </div>
  );
}
