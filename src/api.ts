import type {
  AdminDashboardResponse,
  AdminPairingRow,
  AnonymousGiftCodeItem,
  CabinetActivityType,
  CabinetAdminStatus,
  CabinetDeclarationItem,
  ChecklistState,
  EventPhaseKey,
  EventPhasesMap,
  EventSettings,
  GiftLookupResult,
  GoogleAuthConfig,
  GoogleLoginResponse,
  MePayload,
  PublicOverviewResponse,
  RsvpStatus,
  SecretHintPublic,
  WhisperCardTheme,
  WishlistItem,
} from './types';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      (data && typeof data.error === 'string' && data.error) ||
      `Máy chủ phản hồi lỗi (HTTP ${res.status}). Vui lòng thử lại.`;
    throw new ApiError(res.status, message);
  }
  return data as T;
}

export const api = {
  getOverview(): Promise<PublicOverviewResponse> {
    return apiFetch('/api/public/overview');
  },

  loginWithGoogle(credential: string): Promise<GoogleLoginResponse> {
    return apiFetch('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    });
  },

  localDevLogin(guestId: number): Promise<{ status: 'authenticated'; me: MePayload }> {
    return apiFetch('/api/auth/local-dev-login', {
      method: 'POST',
      body: JSON.stringify({ guestId }),
    });
  },

  logoutGuest(): Promise<{ ok: boolean }> {
    return apiFetch('/api/auth/logout', { method: 'POST' });
  },

  getMe(): Promise<MePayload> {
    return apiFetch('/api/me');
  },

  addSharedHobbyOption(
    label: string
  ): Promise<{ hobbyOptions: string[]; added: string }> {
    return apiFetch('/api/hobby-options', {
      method: 'POST',
      body: JSON.stringify({ label }),
    });
  },

  updateMyProfile(payload: {
    nickname: string;
    rsvpStatus: RsvpStatus;
    hobbiesTags: string[];
    hobbiesNote: string;
    wishlist: WishlistItem[];
    dislikes: string;
  }): Promise<MePayload> {
    return apiFetch('/api/me/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  // --- Sàn Túi Mù & Đấu Giá Kín ---
  buyBlindBoxTagFilter(
    tag: string
  ): Promise<
    MePayload & {
      filterResult: {
        charged: number;
        matchedCount: number;
        alreadyOwned: boolean;
      };
    }
  > {
    return apiFetch('/api/events/blind-box/filter', {
      method: 'POST',
      body: JSON.stringify({ tag }),
    });
  },

  openOrRerollBlindBox(payload: {
    slotIndex?: number;
    isReroll?: boolean;
    activeFilterTags?: string[];
  }): Promise<MePayload> {
    return apiFetch('/api/events/blind-box/open', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  lockBlindBoxTarget(): Promise<MePayload> {
    return apiFetch('/api/events/blind-box/lock', { method: 'POST' });
  },

  directPickBlindBoxTarget(payload: {
    recipientId?: number;
    slotIndex?: number;
  }): Promise<MePayload> {
    return apiFetch('/api/events/blind-box/direct-pick', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  giftCoinsToColleague(payload: {
    recipientId: number;
    amount: number;
    isAnonymous: boolean;
    message: string;
  }): Promise<
    MePayload & {
      giftResult: {
        amount: number;
        recipientName: string;
        isAnonymous: boolean;
      };
    }
  > {
    return apiFetch('/api/events/gift-coins', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // --- Event Đặt Nước, Thiệp Thông Điệp, Quẻ Bói & Đoán Santa ---
  submitDrinkOrder(payload: {
    drinkName: string;
    sugarLevel: string;
    iceLevel: string;
    toppingNote: string;
    cupMessage: string;
    upgradeVip?: boolean;
  }): Promise<MePayload> {
    return apiFetch('/api/events/drink-order', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  sendSecretWhisper(payload: {
    cardTheme: WhisperCardTheme;
    alias: string;
    message: string;
    shareToWall: boolean;
  }): Promise<MePayload & { hints: SecretHintPublic[] }> {
    return apiFetch('/api/events/whisper', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  replySecretWhisper(id: number, replyMessage: string): Promise<MePayload> {
    return apiFetch(`/api/events/whisper/${id}/reply`, {
      method: 'POST',
      body: JSON.stringify({ replyMessage }),
    });
  },

  sendMessageToMySanta(payload: {
    cardTheme: WhisperCardTheme;
    message: string;
    shareToWall: boolean;
  }): Promise<MePayload & { hints: SecretHintPublic[] }> {
    return apiFetch('/api/events/message-to-santa', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  replyRecipientLetterAsSanta(
    id: number,
    replyMessage: string
  ): Promise<MePayload> {
    return apiFetch(`/api/events/santa-letter/${id}/reply`, {
      method: 'POST',
      body: JSON.stringify({ replyMessage }),
    });
  },

  drawFortune(): Promise<MePayload> {
    return apiFetch('/api/events/fortune', { method: 'POST' });
  },

  buyDetectiveTagHint(): Promise<MePayload> {
    return apiFetch('/api/events/detective/buy-tag', { method: 'POST' });
  },

  buyDetectiveDislikesHint(): Promise<MePayload> {
    return apiFetch('/api/events/detective/buy-dislikes', { method: 'POST' });
  },

  activateDetectiveRadar(): Promise<
    MePayload & { radarEliminatedCount: number }
  > {
    return apiFetch('/api/events/detective/radar', { method: 'POST' });
  },

  submitSantaGuess(payload: {
    suspect1Id: number;
    suspect2Id: number | null;
  }): Promise<MePayload> {
    return apiFetch('/api/events/detective/guess', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  claimRecipient(payload: {
    mode: 'manual' | 'random';
    recipientId?: number;
  }): Promise<MePayload> {
    return apiFetch('/api/me/claim', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateChecklist(checklist: ChecklistState): Promise<MePayload> {
    return apiFetch('/api/me/checklist', {
      method: 'PUT',
      body: JSON.stringify({ checklist }),
    });
  },

  postHint(
    alias: string,
    message: string
  ): Promise<MePayload & { hints: SecretHintPublic[] }> {
    return apiFetch('/api/me/hints', {
      method: 'POST',
      body: JSON.stringify({ alias, message }),
    });
  },

  createCabinetDeclaration(payload: {
    activityType: CabinetActivityType;
    note: string;
    photoData: string;
    proofUrl: string;
  }): Promise<MePayload> {
    return apiFetch('/api/me/cabinet', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteCabinetDeclaration(id: number): Promise<MePayload> {
    return apiFetch(`/api/me/cabinet/${id}`, {
      method: 'DELETE',
    });
  },

  // --- Admin ---
  adminCheck(): Promise<{ authenticated: boolean }> {
    return apiFetch('/api/admin/me');
  },

  adminLogin(password: string): Promise<{ ok: boolean }> {
    return apiFetch('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  adminLogout(): Promise<{ ok: boolean }> {
    return apiFetch('/api/admin/logout', { method: 'POST' });
  },

  getAdminDashboard(): Promise<AdminDashboardResponse> {
    return apiFetch('/api/admin/dashboard');
  },

  updateEvent(event: EventSettings): Promise<{ event: EventSettings }> {
    return apiFetch('/api/admin/event', {
      method: 'PUT',
      body: JSON.stringify(event),
    });
  },

  updateAdminPhase(
    phaseKey: EventPhaseKey,
    payload: {
      status?: 'open' | 'closed';
      config?: Record<string, unknown>;
    }
  ): Promise<{ phases: EventPhasesMap }> {
    return apiFetch(`/api/admin/phases/${phaseKey}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  autoMatchAdminStragglers(): Promise<{ ok: boolean; matchedCount: number }> {
    return apiFetch('/api/admin/blind-box/auto-match', { method: 'POST' });
  },

  scoreAdminSantaGuesses(): Promise<{
    ok: boolean;
    hit1Count: number;
    hit2Count: number;
    missCount: number;
    phases: EventPhasesMap;
  }> {
    return apiFetch('/api/admin/detective/score', { method: 'POST' });
  },

  markGiftDropoff(
    giftCode: string,
    droppedOff: boolean
  ): Promise<{ ok: boolean; giftCode: string; giftDroppedOff: boolean }> {
    return apiFetch('/api/admin/gift-dropoff', {
      method: 'POST',
      body: JSON.stringify({ giftCode, droppedOff }),
    });
  },

  lookupGiftCode(
    giftCode: string,
    revealGiver: boolean
  ): Promise<GiftLookupResult> {
    return apiFetch('/api/admin/gift-lookup', {
      method: 'POST',
      body: JSON.stringify({ giftCode, revealGiver }),
    });
  },

  addSingleGuest(payload: {
    name: string;
    nickname: string;
    email?: string;
    googleEmail?: string;
    employeeCode?: string;
  }): Promise<{ id: number }> {
    return apiFetch('/api/admin/guests', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  bulkImportGuests(
    names: string[],
    replaceAll: boolean
  ): Promise<{ addedCount: number; skippedCount: number }> {
    return apiFetch('/api/admin/guests', {
      method: 'POST',
      body: JSON.stringify({ names, replaceAll }),
    });
  },

  updateGuestAdmin(
    id: number,
    payload: {
      name?: string;
      nickname?: string;
      email?: string;
      googleEmail?: string;
      employeeCode?: string;
      active?: boolean;
    }
  ): Promise<{ ok: boolean }> {
    return apiFetch(`/api/admin/guests/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  updateGoogleSettings(payload: {
    googleClientId?: string;
    allowGoogleSelfLink?: boolean;
  }): Promise<GoogleAuthConfig> {
    return apiFetch('/api/admin/google-settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  unlinkGuestGoogle(id: number): Promise<{ ok: boolean }> {
    return apiFetch(`/api/admin/guests/${id}/unlink-google`, {
      method: 'POST',
    });
  },

  deleteGuestAdmin(id: number): Promise<{ ok: boolean }> {
    return apiFetch(`/api/admin/guests/${id}`, { method: 'DELETE' });
  },

  resetGuestPin(id: number): Promise<{ ok: boolean }> {
    return apiFetch(`/api/admin/guests/${id}/reset-pin`, { method: 'POST' });
  },

  resetGuestPick(id: number): Promise<{ ok: boolean }> {
    return apiFetch(`/api/admin/guests/${id}/reset-pick`, { method: 'POST' });
  },

  resetAllPicks(): Promise<{ ok: boolean }> {
    return apiFetch('/api/admin/reset-all-picks', { method: 'POST' });
  },

  factoryResetDatabase(password: string): Promise<{ ok: boolean }> {
    return apiFetch('/api/admin/factory-reset', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  revealPairings(password: string): Promise<{ pairings: AdminPairingRow[] }> {
    return apiFetch('/api/admin/reveal-pairings', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  getAnonymousGiftCodes(): Promise<{ codes: AnonymousGiftCodeItem[] }> {
    return apiFetch('/api/admin/gift-codes');
  },

  reviewCabinetDeclaration(
    id: number,
    payload: { adminStatus?: CabinetAdminStatus; specialCreative?: boolean }
  ): Promise<{ declaration: CabinetDeclarationItem }> {
    return apiFetch(`/api/admin/cabinet/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
};
