import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'

// The campus (an id from UNIVERSITY_CAMPUSES, e.g. "UTM") this person last
// picked for a listing, per account on this device, so the campus picker and
// Discover's "Campus pickup only" filter start there. Not a secret; SecureStore
// is just the key-value store the app already has.
const keyFor = (userId: string) => `zoink_last_campus_${userId.replace(/[^A-Za-z0-9._-]/g, '')}`

export async function getLastCampus(userId: string | undefined): Promise<string | null> {
  if (!userId) return null
  try {
    if (Platform.OS === 'web') return localStorage.getItem(keyFor(userId))
    return await SecureStore.getItemAsync(keyFor(userId))
  } catch {
    return null
  }
}

export async function setLastCampus(userId: string | undefined, campusId: string): Promise<void> {
  if (!userId) return
  try {
    if (Platform.OS === 'web') localStorage.setItem(keyFor(userId), campusId)
    else await SecureStore.setItemAsync(keyFor(userId), campusId)
  } catch {
    // Only a convenience; the picker falls back to the main campus.
  }
}
