import { 
  MasterQuizRoom, 
  CreateRoomPayload, 
  IndividualQuizPayload,
  MasterQuizResult, 
  LeaderboardEntry,
  MasterQuizQuestion,
  RoomHistoryResponse,
  RoomDetailsResponse
} from './MasterQuizTypes';

export interface IMasterQuizPersistenceAdapter {
  generateIndividualQuiz(payload: IndividualQuizPayload): Promise<{
    id: string;
    title: string;
    questions: MasterQuizQuestion[];
    noteIds: string[];
  }>;
  createRoom(payload: CreateRoomPayload): Promise<MasterQuizRoom>;
  joinRoom(code: string, displayName: string): Promise<MasterQuizRoom>;
  getRoomState(code: string): Promise<MasterQuizRoom>;
  startRoom(code: string): Promise<MasterQuizRoom>;
  submitQuiz(code: string | 'individual', answers: Record<number, string>, completionTimeSeconds: number, questionsPayload?: MasterQuizQuestion[]): Promise<MasterQuizResult>;
  getLeaderboard(code: string): Promise<LeaderboardEntry[]>;
  getCreatedRooms(params?: { search?: string; status?: string; page?: number; limit?: number }): Promise<RoomHistoryResponse>;
  getJoinedRooms(params?: { search?: string; status?: string; page?: number; limit?: number }): Promise<RoomHistoryResponse>;
  getRoomDetails(code: string): Promise<RoomDetailsResponse>;
}

export class MasterQuizApiAdapter implements IMasterQuizPersistenceAdapter {
  private getAuthHeader(): Record<string, string> {
    const token = localStorage.getItem('token') || '';
    return token ? { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' };
  }

  async generateIndividualQuiz(payload: IndividualQuizPayload) {
    const res = await fetch('/api/master-quiz/generate', {
      method: 'POST',
      headers: this.getAuthHeader(),
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || err.message || 'Failed to generate Individual Master Quiz');
    }
    return res.json();
  }

  async createRoom(payload: CreateRoomPayload): Promise<MasterQuizRoom> {
    const res = await fetch('/api/master-quiz/rooms/create', {
      method: 'POST',
      headers: this.getAuthHeader(),
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || err.message || 'Failed to create Master Quiz room');
    }
    const data = await res.json();
    return data.room;
  }

  async joinRoom(code: string, displayName: string): Promise<MasterQuizRoom> {
    const res = await fetch('/api/master-quiz/rooms/join', {
      method: 'POST',
      headers: this.getAuthHeader(),
      body: JSON.stringify({ roomCode: code, displayName })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || err.message || 'Failed to join room');
    }
    const data = await res.json();
    return data.room;
  }

  async getRoomState(code: string): Promise<MasterQuizRoom> {
    const res = await fetch(`/api/master-quiz/rooms/${encodeURIComponent(code)}`, {
      headers: this.getAuthHeader()
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || err.message || 'Room not found');
    }
    const data = await res.json();
    return data.room;
  }

  async startRoom(code: string): Promise<MasterQuizRoom> {
    const res = await fetch(`/api/master-quiz/rooms/${encodeURIComponent(code)}/start`, {
      method: 'POST',
      headers: this.getAuthHeader()
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || err.message || 'Failed to start quiz room');
    }
    const data = await res.json();
    return data.room;
  }

  async submitQuiz(code: string | 'individual', answers: Record<number, string>, completionTimeSeconds: number, questionsPayload?: MasterQuizQuestion[]): Promise<MasterQuizResult> {
    const res = await fetch(`/api/master-quiz/rooms/${encodeURIComponent(code)}/submit`, {
      method: 'POST',
      headers: this.getAuthHeader(),
      body: JSON.stringify({ answers, completionTimeSeconds, questionsPayload })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || err.message || 'Failed to submit quiz');
    }
    const data = await res.json();
    return data.result;
  }

  async getLeaderboard(code: string): Promise<LeaderboardEntry[]> {
    const res = await fetch(`/api/master-quiz/rooms/${encodeURIComponent(code)}/leaderboard`, {
      headers: this.getAuthHeader()
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || err.message || 'Failed to fetch leaderboard');
    }
    const data = await res.json();
    return data.leaderboard || [];
  }

  async getCreatedRooms(params?: { search?: string; status?: string; page?: number; limit?: number }): Promise<RoomHistoryResponse> {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.status && params.status !== 'All') query.set('status', params.status);
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));

    const res = await fetch(`/api/master-quiz/rooms/created?${query.toString()}`, {
      headers: this.getAuthHeader()
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || err.message || 'Failed to fetch created rooms');
    }
    return res.json();
  }

  async getJoinedRooms(params?: { search?: string; status?: string; page?: number; limit?: number }): Promise<RoomHistoryResponse> {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.status && params.status !== 'All') query.set('status', params.status);
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));

    const res = await fetch(`/api/master-quiz/rooms/joined?${query.toString()}`, {
      headers: this.getAuthHeader()
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || err.message || 'Failed to fetch joined rooms');
    }
    return res.json();
  }

  async getRoomDetails(code: string): Promise<RoomDetailsResponse> {
    const res = await fetch(`/api/master-quiz/rooms/${encodeURIComponent(code)}/details`, {
      headers: this.getAuthHeader()
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || err.message || 'Failed to fetch room details');
    }
    return res.json();
  }
}

export const masterQuizAdapter = new MasterQuizApiAdapter();
