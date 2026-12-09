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

export interface PublicOverviewResponse {
  event: EventSettings;
  guests: GuestPublicSummary[];
  stats: PublicStats;
  hobbyOptions: string[];
  hints: SecretHintPublic[];
  googleClientId: string;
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

export interface MePayload {
  guest: GuestProfile;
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
  updatedAt: string;
}

export interface AdminStats {
  totalGuests: number;
  totalActive: number;
  pinSetCount: number;
  googleLinkedCount?: number;
  emailConfiguredCount?: number;
  withWishlistCount: number;
  pickedCount: number;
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
