export type RsvpStatus = 'attending' | 'remote_gift' | 'unsure' | 'pending';

export interface DresscodeSwatch {
  name: string;
  hex: string;
}

export interface MilestoneItem {
  key: string;
  dateRange: string;
  title: string;
  description: string;
  chibi: 'register' | 'surprise' | 'dropoff' | 'party';
}

export interface EventSettings {
  id: number;
  title: string;
  subtitle: string;
  welcomeMessage: string;
  eventDate: string;
  eventDateLabel: string;
  venueName: string;
  venueAddress: string;
  mapsUrl: string;
  dresscodeTitle: string;
  dresscodeDesc: string;
  dresscodeSwatches: DresscodeSwatch[];
  budgetText: string;
  rules: string[];
  milestones: MilestoneItem[];
  updatedAt: string;
}

export interface WishlistItem {
  title: string;
  url: string;
  note: string;
}

export interface GuestPublicSummary {
  id: number;
  name: string;
  nickname: string;
  hasPin: boolean;
  hasWishlist: boolean;
  rsvpStatus: RsvpStatus;
}

export interface GuestProfile {
  id: number;
  name: string;
  email?: string;
  googleEmail?: string;
  nickname: string;
  rsvpStatus: RsvpStatus;
  hobbiesTags: string[];
  hobbiesNote: string;
  wishlist: WishlistItem[];
  dislikes: string;
  hasWishlist: boolean;
  active: boolean;
  updatedAt: string;
}

export interface GoogleAuthConfig {
  googleClientId: string;
  clientIdSource: 'env' | 'db' | 'none';
  allowGoogleSelfLink: boolean;
}

export interface GoogleUnlinkedGuestOption {
  id: number;
  name: string;
  nickname: string;
}

export type GoogleLoginResponse =
  | {
      status: 'authenticated';
      me: MePayload;
    }
  | {
      status: 'needs_link';
      linkToken: string;
      googleProfile: {
        email: string;
        name: string;
      };
      availableGuests: GoogleUnlinkedGuestOption[];
    };

export interface PublicStats {
  totalActive: number;
  withWishlistCount: number;
  pickedCount: number;
  droppedOffCount: number;
  attendingCount: number;
}

export interface SecretHintPublic {
  id: number;
  recipientName: string;
  alias: string;
  message: string;
  createdAt: string;
}

export interface MyHintItem {
  id: number;
  alias: string;
  message: string;
  createdAt: string;
}

export interface AnonymousTop10Entry {
  rank: number;
  xp: number;
}

export interface AnonymousLeaderboardTop10 {
  frozen: boolean;
  top10: AnonymousTop10Entry[];
}

export type EventPhaseKey =
  | 'profile_quest'
  | 'blind_box'
  | 'auction'
  | 'drink_order'
  | 'secret_whisper'
  | 'fortune_match'
  | 'guess_santa'
  | 'leaderboard';

export interface EventPhaseItem {
  key: EventPhaseKey;
  status: 'open' | 'closed';
  config: Record<string, unknown>;
  updatedAt: string;
}

export type EventPhasesMap = Record<EventPhaseKey, EventPhaseItem>;

export interface PublicOverviewResponse {
  event: EventSettings;
  guests: GuestPublicSummary[];
  stats: PublicStats;
  hobbyOptions: string[];
  hints: SecretHintPublic[];
  googleClientId: string;
  allowLocalDevLogin?: boolean;
  leaderboardTop10: AnonymousLeaderboardTop10;
  phases: EventPhasesMap;
}

export interface ChecklistState {
  chooseGift: boolean;
  stickId: boolean;
  miniSurprise: boolean;
  keepSecret: boolean;
}

export interface SecretAssignment {
  method: 'manual' | 'random';
  giftCode: string;
  checklist: ChecklistState;
  giftDroppedOff: boolean;
  droppedOffAt: string | null;
  createdAt: string;
  recipient: GuestProfile;
}

export interface RecipientCandidate extends GuestProfile {
  alreadyClaimed: boolean;
  lockedByDeadlockGuard: boolean;
  canPick: boolean;
}

export interface EligiblePool {
  eligible: GuestProfile[];
  candidates: RecipientCandidate[];
  deadlockGuardActive: boolean;
  totalActive: number;
  remainingGiverCount: number;
}

export type CabinetActivityType = 'mini_gift' | 'hint' | 'puzzle' | 'surprise';
export type CabinetAdminStatus = 'pending' | 'approved' | 'rejected';

export interface CabinetDeclarationItem {
  id: number;
  guestId: number;
  guestName?: string;
  guestNickname?: string;
  activityType: CabinetActivityType;
  note: string;
  photoData: string;
  proofUrl: string;
  adminStatus: CabinetAdminStatus;
  specialCreative: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AnonymousGiftCodeItem {
  giftCode: string;
  giftDroppedOff: boolean;
  droppedOffAt: string | null;
}

export interface PointTransactionItem {
  id: number;
  eventKey: string;
  xpDelta: number;
  coinsDelta: number;
  reason: string;
  createdAt: string;
}

export interface WalletSummary {
  xpTotal: number;
  coinsBalance: number;
  myRank: number | null;
  totalPlayers: number;
  profileCompletedRank: number | null;
  transactions: PointTransactionItem[];
}

export interface BlindBoxSlotItem {
  slotIndex: number;
  label: string;
  settled: boolean;
  lockedByDeadlockGuard: boolean;
  hobbiesTags: string[];
  hobbiesNote: string;
  wishlistCount: number;
  matchedPurchasedTags: string[];
}

export interface BlindBoxPreviewCandidate extends GuestProfile {
  slotIndex: number;
}

export interface BlindBoxArenaPayload {
  blindBoxOpen: boolean;
  hasFinalAssignment: boolean;
  filterTagCost: number;
  directPickCost: number;
  boxes: BlindBoxSlotItem[];
  myState: {
    purchasedTags: string[];
    rerollCount: number;
    maxRerolls: number;
    nextRerollCost: number | null;
    previewCandidate: BlindBoxPreviewCandidate | null;
  };
}

export interface MyDrinkOrderItem {
  drinkName: string;
  sugarLevel: string;
  iceLevel: string;
  toppingNote: string;
  cupMessage: string;
  isVip: boolean;
  updatedAt: string;
}

export type WhisperCardTheme = 'warm_pine' | 'crimson_wax' | 'golden_star';

export interface WhisperCardItem {
  id: number;
  cardTheme: WhisperCardTheme;
  alias: string;
  senderName?: string;
  message: string;
  isPublic?: boolean;
  replyMessage: string;
  repliedAt: string | null;
  createdAt: string;
}

export interface FortuneResult {
  compatibilityPct: number;
  sharedTags: string[];
  santaTotalHobbiesCount: number;
  commentary: string;
}

export interface DetectiveSuspectEntry {
  id: number;
  name: string;
  nickname: string;
  hobbiesTags: string[];
  dislikes?: string;
}

export interface MyEventsBundle {
  phases: EventPhasesMap;
  arena: BlindBoxArenaPayload;
  drinkOrder: {
    open: boolean;
    shopName: string;
    menuItems: string[];
    vipUpgradeCost: number;
    myOrder: MyDrinkOrderItem | null;
    incomingDrink: {
      hasOrder: boolean;
      isVip: boolean;
    };
  };
  whispers: {
    open: boolean;
    hasIncomingSanta: boolean;
    messageToSantaCost: number;
    sent: WhisperCardItem[];
    inbox: WhisperCardItem[];
    lettersToMySanta: WhisperCardItem[];
    lettersFromMyRecipient: WhisperCardItem[];
  };
  detective: {
    fortuneOpen: boolean;
    guessOpen: boolean;
    scored: boolean;
    hasIncomingSanta: boolean;
    fortuneDrawn: boolean;
    fortune: FortuneResult | null;
    unlockedExtraTags: string[];
    remainingHiddenTagsCount: number;
    unlockedDislikes: boolean;
    santaDislikesText: string | null;
    tagHintCost: number;
    dislikesHintCost: number;
    radarCost: number;
    radarBatchSize: number;
    radarUses: number;
    radarMaxUses: number;
    eliminatedIds: number[];
    suspect1Id: number | null;
    suspect2Id: number | null;
    scoredXp: number | null;
    suspectDirectory: DetectiveSuspectEntry[];
  };
}

export interface MePayload {
  guest: GuestProfile;
  wallet: WalletSummary;
  leaderboardTop10: AnonymousLeaderboardTop10;
  events: MyEventsBundle;
  assignment: SecretAssignment | null;
  pool: EligiblePool | null;
  hobbyOptions: string[];
  myHints: MyHintItem[];
  myCabinetDeclarations: CabinetDeclarationItem[];
  mySponsorAmount: number;
}

export interface AdminGuestRow {
  id: number;
  name: string;
  email: string;
  googleEmail: string;
  googleName: string;
  isGoogleLinked: boolean;
  employeeCode: string;
  nickname: string;
  rsvpStatus: RsvpStatus;
  active: boolean;
  hasPin: boolean;
  hasWishlist: boolean;
  wishlistCount: number;
  hasPicked: boolean;
  hasBeenPicked: boolean;
  giftDroppedOff: boolean;
  cabinetCount: number;
  cabinetApprovedCount: number;
  sponsorAmount: number;
  xpTotal: number;
  coinsBalance: number;
  profileCompletedRank: number | null;
  updatedAt: string;
}

export interface AdminLeaderboardEntry {
  rank: number;
  guestId: number;
  name: string;
  email: string;
  nickname: string;
  xpTotal: number;
  coinsBalance: number;
  profileCompletedRank: number | null;
}

export interface AdminStats {
  totalGuests: number;
  totalActive: number;
  pinSetCount: number;
  googleLinkedCount?: number;
  emailConfiguredCount?: number;
  profileCompletedCount?: number;
  withWishlistCount: number;
  pickedCount: number;
  blindBoxLockedCount?: number;
  auctionActiveBiddersCount?: number;
  drinkOrdersCount?: number;
  guessesSubmittedCount?: number;
  droppedOffCount: number;
  attendingCount: number;
  cabinetDeclaredGuestsCount: number;
  cabinetTotalSubmissions: number;
  cabinetPendingCount: number;
  sponsorFundTotal: number;
}

export interface AdminDashboardResponse {
  event: EventSettings;
  googleAuth: GoogleAuthConfig;
  phases: EventPhasesMap;
  leaderboard: AdminLeaderboardEntry[];
  guests: AdminGuestRow[];
  stats: AdminStats;
  cabinetDeclarations: CabinetDeclarationItem[];
  anonymousGiftCodes: AnonymousGiftCodeItem[];
}

export interface AdminPairingRow {
  id: number;
  giverId: number;
  giverName: string;
  recipientId: number;
  recipientName: string;
  giftCode: string;
  giftDroppedOff: boolean;
  method: 'manual' | 'random';
  createdAt: string;
}

export interface GiftLookupResult {
  giftCode: string;
  recipientName: string;
  recipientNickname: string;
  giverName: string | null;
  giverNickname: string | null;
  giftDroppedOff: boolean;
  droppedOffAt: string | null;
}
