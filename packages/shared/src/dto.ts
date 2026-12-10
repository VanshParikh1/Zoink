import type {
  VerificationStatus,
  BookingStatus,
  PaymentStatus,
  DepositStatus,
  DisputeStatus,
  ReviewRole,
  ReviewObligationStatus,
  University,
} from '../generated/prisma-models'

// Narrow, safe user projection used across booking/listing/conversation/review
// responses. Deliberately excludes internal fields like stripeCustomerId /
// stripeAccountId that live on the User model but must never reach the client.
export interface UserSummary {
  id: string
  firstName: string
  lastName: string
  avatarUrl: string | null
  verificationStatus?: VerificationStatus
}

export interface ListingImageSummary {
  id: string
  url: string
  order: number
}

export interface ListingResponse {
  id: string
  title: string
  description: string
  category: string
  dailyPrice: string
  itemValue: string
  depositAmount: string
  isAvailable: boolean
  // Denormalized item-rating rollup (see Listing.avgRating). avgRating is null
  // until the listing has at least one borrower-authored item rating.
  avgRating: number | null
  reviewCount: number
  latitude: number
  longitude: number
  city: string
  address: string | null
  // Campus pickup (see Listing.pickupOnCampus). Missing from servers older
  // than 2026-12-10, so the app treats undefined as false / null.
  pickupOnCampus?: boolean
  meetsOnCampus?: boolean
  campus?: University | null
  // Which of the school's campuses, e.g. "UTM" (UNIVERSITY_CAMPUSES ids).
  campusSite?: string | null
  createdAt: string
  updatedAt: string
  ownerId: string
  owner: UserSummary
  images: ListingImageSummary[]
}

export interface ListingBrowseItem extends ListingResponse {
  distanceKm: number | null
}

export interface BrowseListingsResult {
  items: ListingBrowseItem[]
  meta: {
    total: number
    limit: number
    offset: number
    hasMore: boolean
  }
}

export interface UserReputationResponse {
  reviewsReceivedCount: number
  rentalsCompletedCount: number
  overallRenterRating: number | null
  overallLenderRating: number | null
  renterReliabilityAvg: number | null
  renterCareAvg: number | null
  renterCommunicationAvg: number | null
  lenderAccuracyAvg: number | null
  lenderConditionAvg: number | null
  lenderCommunicationAvg: number | null
  updatedAt: string
}

export interface PublicProfileResponse {
  id: string
  firstName: string
  lastName: string
  avatarUrl: string | null
  bio: string | null
  verificationStatus: VerificationStatus
  verifiedAt: string | null
  createdAt: string
  reputation: UserReputationResponse | null
  /** Their school, for the profile's school tag. Missing from servers before
   *  2026-12-10; null if it isn't known. */
  university?: University | null
}

// GET /users/me/blocks — one row per user the caller has blocked.
export interface BlockedUserResponse {
  id: string
  firstName: string
  lastName: string
  avatarUrl: string | null
  blockedAt: string
}

// Per-category push/notification toggles. Default true; VERIFICATION_*
// notifications are account-critical and not covered by any toggle.
export interface NotificationPreferences {
  notifyMessages: boolean
  notifyBookingActivity: boolean
  notifyPaymentsPayouts: boolean
  notifyDepositUpdates: boolean
  notifyReviews: boolean
}

// getMe() does not fetch reputation — this is intentionally its own shape
// rather than extending PublicProfileResponse.
export interface MyProfileResponse {
  id: string
  email: string
  firstName: string
  lastName: string
  phone: string | null
  avatarUrl: string | null
  bio: string | null
  verificationStatus: VerificationStatus
  verifiedAt: string | null
  createdAt: string
  notificationPreferences: NotificationPreferences
  termsVersion: string | null
  privacyVersion: string | null
  termsAcceptedAt: string | null
}

export interface ReviewObligationScoreLabels {
  scoreAKey: string
  scoreBKey: string
  scoreCKey: string
}

export interface PendingReviewResponse {
  id: string
  bookingId: string
  reviewerRole: ReviewRole
  status: ReviewObligationStatus
  scoreLabels: ReviewObligationScoreLabels
  createdAt: string
  reviewee: UserSummary
  booking: {
    id: string
    startDate: string
    endDate: string
    completedAt: string | null
    listing: Pick<ListingResponse, 'id' | 'title' | 'category' | 'images'>
  }
}

export interface ReviewResponse {
  id: string
  bookingId: string
  reviewerId: string
  revieweeId: string
  reviewerRole: ReviewRole
  scoreA: number
  scoreB: number
  scoreC: number
  itemRating: number | null
  itemNotes: string | null
  personNotes: string | null
  createdAt: string
}

export interface SubmitReviewResult {
  review: ReviewResponse
  pendingRemaining: number
  reviewee: UserSummary
  booking: {
    id: string
    listing: Pick<ListingResponse, 'id' | 'title'>
  }
}

export interface BookingListingSnapshot {
  id: string
  title: string
  category: string
  dailyPrice: string
  itemValue: string
  city: string
  address: string | null
  isAvailable: boolean
  images: ListingImageSummary[]
}

export interface ReviewObligationSummary {
  id: string
  userId: string
  targetUserId: string
  reviewerRole: ReviewRole
  status: ReviewObligationStatus
  submittedReviewId: string | null
  createdAt: string
  updatedAt: string
}

export interface BookingResponse {
  id: string
  status: BookingStatus
  version: number
  /** Booked first day: that calendar day at 00:00 UTC. */
  startDate: string
  /** Booked last day (inclusive): that calendar day at 00:00 UTC. */
  endDate: string
  /** When both parties Zoinked It at pickup / at return; null until then. */
  pickedUpAt: string | null
  returnedAt: string | null
  totalPrice: number
  paymentStatus: PaymentStatus
  depositAmount: number
  commissionAmount: number
  ownerPayout: number
  /** The renter's service fee, snapshotted at request time and charged on top
   *  of totalPrice. 0 on bookings requested before the fee existed. */
  renterFee: number
  /** What the rent payment charges (or holds) in dollars, deposit excluded:
   *  rental + service fee + insurance, plus the legacy sales tax still on the
   *  record of bookings charged before it was dropped. The renter's "Total". */
  chargedTotal: number
  insuranceOptIn: boolean
  insuranceFee: number
  stripePaymentIntentId: string | null
  stripeDepositPaymentIntentId: string | null
  depositStatus: DepositStatus | null
  stripeChargeId: string | null
  stripeTransferId: string | null
  paidAt: string | null
  refundedAt: string | null
  payoutSentAt: string | null
  pickupPhotos: string[]
  returnPhotos: string[]
  handoffInitiatedAt: string | null
  returnInitiatedAt: string | null
  ownerPickupTappedAt: string | null
  renterPickupTappedAt: string | null
  ownerReturnTappedAt: string | null
  renterReturnTappedAt: string | null
  disputeStatus: DisputeStatus
  disputedAt: string | null
  disputeReason: string | null
  renterId: string
  ownerId: string
  listingId: string
  conversationId: string | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
  listing: BookingListingSnapshot
  renter: UserSummary
  owner: UserSummary
  reviewObligations: ReviewObligationSummary[]
  pendingReview: PendingReviewResponse | null
  paymentClientSecret?: string | null
}

export interface ConversationListingSnapshot {
  id: string
  title: string
  category: string
  city: string
  dailyPrice: string
  images: ListingImageSummary[]
}

export interface ConversationMessagePreview {
  id: string
  body: string
  senderId: string
  createdAt: string
}

export interface ConversationResponse {
  id: string
  listingId: string
  listing: ConversationListingSnapshot
  renterId: string
  renter: UserSummary
  ownerId: string
  owner: UserSummary
  createdAt: string
  updatedAt: string
  lastMessage: ConversationMessagePreview | null
  unread: boolean
  // The conversation's currently ACCEPTED-and-unpaid booking, if any — the
  // only booking status that needs a "pay now" prompt in the messages UI.
  // Null once it's CONFIRMED (paid) or if there's no such booking at all.
  acceptedUnpaidBookingId: string | null
}

export interface ConversationInFlightBooking {
  id: string
  status: BookingStatus
  updatedAt: string
}

// GET /conversations/:id — the single conversation plus its in-flight
// bookings (status PENDING/ACCEPTED/ACTIVE), most-recent-by-updatedAt first.
// The chat header's listing context and lender CTA derive from bookings[0].
export interface ConversationDetailResponse extends ConversationResponse {
  bookings: ConversationInFlightBooking[]
}

export interface MessageResponse {
  id: string
  conversationId: string
  senderId: string
  sender: UserSummary
  body: string
  createdAt: string
}

// ── Paginated lists ───────────────────────────────────────────────────────────
// A list request that sends `limit` (or a `cursor`) gets one page in these
// shapes, with only the fields its list screen renders. Without them the
// endpoint answers as it always did (capped), for app builds released before
// pagination. See backend/src/utils/pagination.ts.

export interface Page<T> {
  items: T[]
  /** Send back as `cursor` for the next page; null on the last one. */
  nextCursor: string | null
}

/** A browse/search result card: GET /listings?limit=… */
export type ListingCardItem = Pick<
  ListingResponse,
  'id' | 'ownerId' | 'title' | 'category' | 'dailyPrice' | 'depositAmount' | 'pickupOnCampus' | 'meetsOnCampus' | 'campus' | 'campusSite'
> & {
  /** The first photo only (or none). */
  images: ListingImageSummary[]
  distanceKm: number | null
  /** The owner's school, for the card's school tag. Missing from servers
   *  before 2026-12-10; null if the owner's school isn't known. */
  ownerUniversity?: University | null
}

/** GET /listings/me?limit=…, most recent booking activity first. */
export type MyListingItem = Pick<ListingResponse, 'id' | 'title' | 'category' | 'dailyPrice' | 'depositAmount' | 'isAvailable'> & {
  images: ListingImageSummary[]
  /** A booking of this listing that is mid-rental (PICKUP_PENDING, ACTIVE or RETURN_PENDING), if any. */
  activeBookingId: string | null
}

/** GET /bookings/me?limit=… and /bookings/requests?limit=… rows. */
export interface BookingListItem {
  id: string
  status: BookingStatus
  startDate: string
  endDate: string
  totalPrice: number
  ownerPayout: number
  listingId: string
  renterId: string
  ownerId: string
  listing: Pick<BookingListingSnapshot, 'id' | 'title' | 'category' | 'dailyPrice' | 'images'>
  renter: Pick<UserSummary, 'id' | 'firstName' | 'lastName'>
  owner: Pick<UserSummary, 'id' | 'firstName' | 'lastName'>
}

/** Live rentals first (soonest start first), then everything else (latest start first). */
export interface BookingListPage extends Page<BookingListItem> {
  /** Every booking in this list, all pages. */
  total: number
  /** Of those, how many are PENDING (waiting on the owner). */
  pendingCount: number
}

/** GET /conversations/me?limit=… */
export interface ConversationListPage extends Page<ConversationResponse> {
  /** Conversations, across all pages, whose latest message is unread by the caller. */
  unreadCount: number
}

/** GET /conversations/:id/messages?limit=… rows (no sender object; the thread knows both people). */
export type MessageListItem = Omit<MessageResponse, 'sender'>
