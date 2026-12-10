import { useEffect, useState } from 'react'
import { Platform } from 'react-native'
import * as SecureStore from 'expo-secure-store'

// The "How Zoink works" guide's progress on this device, per user: whether
// the Home banner was dismissed (or a guide finished, which also retires it)
// and which of the two guides have been seen. Kept in a small in-memory store
// so Home, the guide picker and Profile all update the moment it changes.

export type GuideKind = 'renting' | 'lending'

export type GuideState = {
  loaded: boolean
  bannerDismissed: boolean
  seen: Record<GuideKind, boolean>
}

const KEY_PREFIX = 'zoink_guide'
const EMPTY: GuideState = { loaded: false, bannerDismissed: false, seen: { renting: false, lending: false } }

let currentUserId: string | null = null
let state: GuideState = EMPTY
let loading: Promise<void> | null = null
const listeners = new Set<(next: GuideState) => void>()

function key(userId: string, name: string) {
  return `${KEY_PREFIX}_${name}_${userId}`
}

async function read(k: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') return localStorage.getItem(k)
    return await SecureStore.getItemAsync(k)
  } catch {
    return null
  }
}

async function write(k: string) {
  try {
    if (Platform.OS === 'web') localStorage.setItem(k, '1')
    else await SecureStore.setItemAsync(k, '1')
  } catch {
    // Not saved: the banner may show again next launch, which is harmless.
  }
}

function publish(next: GuideState) {
  state = next
  for (const listener of listeners) listener(next)
}

function load(userId: string) {
  if (currentUserId === userId && (state.loaded || loading)) return loading ?? Promise.resolve()
  currentUserId = userId
  state = EMPTY
  loading = Promise.all([
    read(key(userId, 'banner_dismissed')),
    read(key(userId, 'seen_renting')),
    read(key(userId, 'seen_lending')),
  ]).then(([banner, renting, lending]) => {
    loading = null
    if (currentUserId !== userId) return
    publish({ loaded: true, bannerDismissed: Boolean(banner), seen: { renting: Boolean(renting), lending: Boolean(lending) } })
  })
  return loading
}

/** The guide's progress for this user; `loaded` is false until it's read. */
export function useGuideState(userId: string | undefined): GuideState {
  const [snapshot, setSnapshot] = useState<GuideState>(userId && currentUserId === userId ? state : EMPTY)
  useEffect(() => {
    if (!userId) return
    const listener = (next: GuideState) => {
      if (currentUserId === userId) setSnapshot(next)
    }
    listeners.add(listener)
    load(userId)
    if (currentUserId === userId) setSnapshot(state)
    return () => {
      listeners.delete(listener)
    }
  }, [userId])
  return snapshot
}

/** Hides the Home banner for good (the guide stays under Profile > Help). */
export async function dismissGuideBanner(userId: string) {
  if (currentUserId === userId) publish({ ...state, bannerDismissed: true })
  await write(key(userId, 'banner_dismissed'))
}

/** Marks one guide as seen. Finishing either guide also retires the banner. */
export async function markGuideSeen(userId: string, guide: GuideKind) {
  if (currentUserId === userId) publish({ ...state, bannerDismissed: true, seen: { ...state.seen, [guide]: true } })
  await Promise.all([write(key(userId, `seen_${guide}`)), write(key(userId, 'banner_dismissed'))])
}
