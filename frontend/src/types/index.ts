export type {
  BookingStatus,
  PaymentStatus,
  DisputeStatus,
  DisputeReason,
  Dispute,
  ReviewRole,
  BookingEvent,
  ReportTargetType,
  ReportReason,
  ReportStatus,
  Report,
} from '@zoink/shared'

export type {
  UserSummary as User,
  ListingImageSummary as ListingImage,
  ListingResponse as Listing,
  ListingBrowseItem,
  BookingResponse as Booking,
  BookingListingSnapshot as ListingPreview,
  PendingReviewResponse as PendingReview,
  SubmitReviewResult as SubmittedReviewResult,
  ConversationResponse as Conversation,
  ConversationDetailResponse as ConversationDetail,
  MessageResponse as Message,
  NotificationPreferences,
  BlockedUserResponse as BlockedUser,
} from '@zoink/shared'

import type {
  PublicProfileResponse,
  MyProfileResponse,
  NotificationPreferences,
  ListingBrowseItem,
  BookingStatus,
  PaymentStatus,
  DisputeStatus,
  DisputeReason,
  ReportTargetType,
  ReportReason,
  ReportStatus,
} from '@zoink/shared'

// Decorative, demo-mode-only fields — the real backend never returns these.
export interface ProfileReviewHighlight {
  id: string
  quote: string
  label: string
}

export type PublicProfile = PublicProfileResponse & {
  spotlightTags?: string[]
  reviewHighlights?: ProfileReviewHighlight[]
}

// getMyProfile() in usersApi.ts merges /users/me (email, phone) with
// /users/{id} (reputation and the rest of the public profile fields), so the
// composed frontend MyProfile extends the public shape rather than getMe()'s
// raw response.
export type MyProfile = PublicProfileResponse &
  Pick<MyProfileResponse, 'email' | 'phone' | 'notificationPreferences' | 'termsVersion' | 'privacyVersion' | 'termsAcceptedAt'> & {
    spotlightTags?: string[]
    reviewHighlights?: ProfileReviewHighlight[]
  }

// Admin dispute endpoints return raw Prisma rows (not the DTO-mapped shapes used
// elsewhere), so totalPrice comes through as a Decimal-serialized string, not a number.
export interface AdminDisputeListItem {
  id: string
  bookingId: string
  raisedByUserId: string
  reason: DisputeReason
  description: string
  status: DisputeStatus
  resolutionNotes: string | null
  resolvedByAdminId: string | null
  // Cents refunded via Stripe, set only when status is RESOLVED_REFUND (may be less
  // than booking.totalPrice for a partial refund). Null for every other resolution.
  refundAmountCents: number | null
  createdAt: string
  updatedAt: string
  resolvedAt: string | null
  booking: {
    id: string
    status: BookingStatus
    totalPrice: string
  }
  raisedByUser: {
    id: string
    email: string
    firstName: string
  }
}

/** GET /admin/bookings/overdue (D-1). */
export interface AdminOverdueBooking {
  id: string
  status: BookingStatus
  startDate: string
  endDate: string
  pickedUpAt: string | null
  overdueAt: string
  depositAmount: string
  depositStatus: string | null
  disputeStatus: string
  listing: { id: string; title: string }
  renter: { id: string; firstName: string; email: string }
  owner: { id: string; firstName: string; email: string }
}

export interface AdminBlockedPayout {
  id: string
  payoutBlockedAt: string
  ownerPayout: string
  completedAt: string | null
  listing: { id: string; title: string }
  owner: { id: string; firstName: string; email: string }
  blockedReason: string | null
}

export interface AdminDisputeDetail extends Omit<AdminDisputeListItem, 'booking'> {
  booking: {
    id: string
    status: BookingStatus
    paymentStatus: PaymentStatus
    totalPrice: string
    insuranceFee: string
    // The renter's service fee; absent from older backends.
    renterFeeCents?: number
    // What the rent payment charged, in cents; absent from older backends.
    chargedCents?: number
    refundedAmountCents: number
    depositAmount: string
    // Absent from older backends.
    depositStatus?: string | null
    depositHoldExpiresAt?: string | null
    pickupPhotos: string[]
    returnPhotos: string[]
    handoffInitiatedAt: string | null
    returnInitiatedAt: string | null
  }
  resolvedByAdmin: {
    id: string
    email: string
    firstName: string
  } | null
}

// Admin report endpoint returns raw Prisma rows (not DTO-mapped), same shape
// as AdminDisputeListItem above.
export interface AdminReportListItem {
  id: string
  reporterId: string
  targetType: ReportTargetType
  targetId: string
  // Human-readable target name resolved server-side (listing title / user's
  // full name / message sender + body). Falls back to "[deleted listing]" /
  // "[deleted user]" / "[deleted message]" when the target no longer exists.
  targetLabel: string
  reason: ReportReason
  description: string | null
  status: ReportStatus
  adminNotes: string | null
  createdAt: string
  reviewedAt: string | null
  reviewedByAdminId: string | null
  reporter: {
    id: string
    email: string
    firstName: string
  }
}
