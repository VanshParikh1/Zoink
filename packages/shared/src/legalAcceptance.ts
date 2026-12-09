import { TERMS_VERSION } from '../legal/terms'
import { PRIVACY_VERSION } from '../legal/privacy'

// Versions whose acceptance still counts, so bumping a version does not by
// itself force everyone back through the acceptance screen. Leave a previous
// version in this list when the change does not need fresh consent; take it
// out (keeping only the current one) when users must accept again.
//
// 1.0 stays accepted: the 1.1 bump (renter service fee, December 2026) went
// out while every account was a test account, so no re-acceptance was asked.
export const ACCEPTED_TERMS_VERSIONS: readonly string[] = ['1.0', TERMS_VERSION]
export const ACCEPTED_PRIVACY_VERSIONS: readonly string[] = [PRIVACY_VERSION]

export function needsLegalReacceptance(
  termsVersion: string | null | undefined,
  privacyVersion: string | null | undefined
): boolean {
  return (
    !termsVersion || !ACCEPTED_TERMS_VERSIONS.includes(termsVersion) ||
    !privacyVersion || !ACCEPTED_PRIVACY_VERSIONS.includes(privacyVersion)
  )
}
