import React, { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import * as Location from 'expo-location'
import { UNIVERSITY_CAMPUSES, UNIVERSITY_SHORT_LABELS, campusOf, type University } from '@zoink/shared'
import { haptics } from '../utils/haptics'
import { colors } from '../theme/colors'
import { border, radius, space } from '../theme/tokens'
import { fonts, type } from '../theme/typography'
import LocationMapPreview from './LocationMapPreview'
import LocationMapModal from './LocationMapModal'
import Button from './mockup/Button'
import Chip from './mockup/Chip'
import TextField from './mockup/TextField'

export type Coords = { latitude: number; longitude: number }

// Where the map starts before a location is known.
export const DEFAULT_COORDS: Coords = { latitude: 43.6532, longitude: -79.3832 }

type LocationStatus = 'idle' | 'loading' | 'granted' | 'denied' | 'error'

type Props = {
  /** The lender's school; null hides the campus options (no school known). */
  campus: University | null
  onCampus: boolean
  onChangeOnCampus: (value: boolean) => void
  meetsOnCampus: boolean
  onChangeMeetsOnCampus: (value: boolean) => void
  /** Which of the school's campuses (UNIVERSITY_CAMPUSES id); null = its main one. */
  campusSite: string | null
  onChangeCampusSite: (campusId: string) => void
  /** Show the area search and map when "My area" is picked. */
  showArea?: boolean
  /** The spot the listing already has (Edit); the map starts there and the
   *  device location isn't used unless asked for. */
  initialCoords?: Coords | null
  /** The spot picked on the map, by search or from the device; null if none yet. */
  onCoords: (coords: Coords | null) => void
  /** A city name from the device's location, to fill the City field. */
  onCity?: (city: string) => void
}

/**
 * The listing's pickup: "On campus" (the lender's school, one tap) or "My
 * area" (a spot they set), with an optional "Can also meet on campus" switch
 * for the latter. Campus pickup is school-level only and free; the exact
 * spot is agreed in messages.
 */
export default function PickupLocationField({
  campus,
  onCampus,
  onChangeOnCampus,
  meetsOnCampus,
  onChangeMeetsOnCampus,
  campusSite,
  onChangeCampusSite,
  showArea = true,
  initialCoords = null,
  onCoords,
  onCity,
}: Props) {
  const school = campus ? UNIVERSITY_SHORT_LABELS[campus] : null
  // Schools with several campuses (UofT: UTSG, UTM, UTSC) pick one.
  const campuses = campus ? UNIVERSITY_CAMPUSES[campus] : []
  const selected = campus ? campusOf(campus, campusSite) : null
  const place = selected && campuses.length > 1 ? `${selected.short} (${selected.name})` : school

  const campusChoices =
    campuses.length > 1 ? (
      <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel="Which campus">
        {campuses.map((option) => (
          <Chip
            key={option.id}
            label={option.short === option.name ? option.name : `${option.short} · ${option.name}`}
            active={selected?.id === option.id}
            onPress={() => {
              haptics.tap()
              onChangeCampusSite(option.id)
            }}
          />
        ))}
      </View>
    ) : null

  return (
    <View style={styles.field}>
      <Text style={styles.label}>Pickup</Text>
      {school ? (
        <View style={styles.choices}>
          <Chip
            label={campuses.length > 1 ? 'On campus' : `On campus (${school})`}
            active={onCampus}
            onPress={() => {
              haptics.tap()
              onChangeOnCampus(true)
            }}
          />
          <Chip
            label="My area"
            active={!onCampus}
            onPress={() => {
              haptics.tap()
              onChangeOnCampus(false)
            }}
          />
        </View>
      ) : null}

      {onCampus && school ? (
        <>
          {campusChoices}
          <Text style={styles.caption}>
            Renters pick it up at {place}. You'll agree on the exact spot in messages.
          </Text>
        </>
      ) : (
        <>
          {showArea ? <PickupAreaPicker initialCoords={initialCoords} onCoords={onCoords} onCity={onCity} /> : null}
          {school ? (
            <View style={styles.toggleRow}>
              <View style={styles.toggleTextBlock}>
                <Text style={styles.toggleText}>Can also meet on campus</Text>
                <Text style={styles.caption}>You'll bring it to {place} for free.</Text>
              </View>
              <Switch
                value={meetsOnCampus}
                onValueChange={(value) => {
                  haptics.tap()
                  onChangeMeetsOnCampus(value)
                }}
                trackColor={{ false: colors.tan, true: colors.green }}
                ios_backgroundColor={colors.tan}
                accessibilityLabel="Can also meet on campus"
              />
            </View>
          ) : null}
          {school && meetsOnCampus ? campusChoices : null}
        </>
      )}
    </View>
  )
}

/** Search, map and "Use my current location" for an own-area pickup. */
function PickupAreaPicker({ initialCoords, onCoords, onCity }: Pick<Props, 'initialCoords' | 'onCoords' | 'onCity'>) {
  const [deviceCoords, setDeviceCoords] = useState<Coords | null>(null)
  const [locationStatus, setLocationStatus] = useState<LocationStatus>('idle')
  // Edit starts from the listing's saved spot; Create from the device.
  const [pinOverride, setPinOverride] = useState<Coords | null>(initialCoords ?? null)
  const [locationQuery, setLocationQuery] = useState('')
  const [locationSearching, setLocationSearching] = useState(false)
  const [locationSearchError, setLocationSearchError] = useState('')
  const [mapModalVisible, setMapModalVisible] = useState(false)

  const effectiveCoords = pinOverride ?? deviceCoords
  const mapCoords = effectiveCoords ?? DEFAULT_COORDS

  useEffect(() => {
    onCoords(effectiveCoords)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveCoords?.latitude, effectiveCoords?.longitude])

  const refreshLocation = async (autofill: boolean) => {
    setLocationStatus('loading')

    try {
      const permission = await Location.requestForegroundPermissionsAsync()
      if (permission.status !== 'granted') {
        setLocationStatus('denied')
        return
      }

      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      })
      const nextCoords = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      }
      setDeviceCoords(nextCoords)
      setLocationStatus('granted')

      if (autofill && onCity) {
        try {
          const [place] = await Location.reverseGeocodeAsync(nextCoords)
          if (place) {
            const city = place.city || place.subregion || place.region || ''
            if (city) onCity(city)
          }
        } catch {
          // Reverse geocoding is a nice-to-have; keep the raw coords either way.
        }
      }
    } catch {
      setLocationStatus('error')
    }
  }

  // Only use the location automatically when permission is already granted,
  // so opening the form never pops a permission prompt; otherwise the user
  // taps "Use my current location".
  useEffect(() => {
    if (initialCoords) return
    Location.getForegroundPermissionsAsync()
      .then((permission) => {
        if (permission.status === 'granted') refreshLocation(true)
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function useCurrentLocation() {
    setPinOverride(null)
    refreshLocation(false)
  }

  async function searchLocation() {
    const query = locationQuery.trim()
    if (!query) return

    setLocationSearching(true)
    setLocationSearchError('')
    try {
      const [result] = await Location.geocodeAsync(query)
      if (!result) {
        setLocationSearchError('Could not find that place. Try a different search.')
        return
      }
      setPinOverride({ latitude: result.latitude, longitude: result.longitude })
    } catch {
      setLocationSearchError('Could not find that place. Try a different search.')
    } finally {
      setLocationSearching(false)
    }
  }

  return (
    <View style={styles.field}>
      <Text style={styles.caption}>Help renters find your item. Only the city is shown publicly.</Text>
      <TextField
        placeholder="Search a place, e.g. Kensington Market"
        value={locationQuery}
        onChangeText={setLocationQuery}
        onSubmitEditing={searchLocation}
        returnKeyType="search"
        leftIcon={<Feather name="search" size={18} color={colors.mutedAlt} />}
        rightAccessory={
          <Pressable onPress={searchLocation} disabled={locationSearching} hitSlop={14} accessibilityRole="button" accessibilityLabel="Search">
            <Text style={styles.go}>{locationSearching ? '…' : 'Go'}</Text>
          </Pressable>
        }
        error={locationSearchError || undefined}
      />
      <LocationMapPreview latitude={mapCoords.latitude} longitude={mapCoords.longitude} onPress={() => setMapModalVisible(true)} />
      <Text style={styles.caption}>
        {locationStatus === 'loading' && !effectiveCoords
          ? 'Finding your location… tap the map or search to set it manually.'
          : locationStatus === 'denied' && !effectiveCoords
            ? 'Location permission denied — tap the map or search to set your spot.'
            : 'Tap the map to fine-tune the exact spot renters will see.'}
      </Text>
      {pinOverride || !deviceCoords ? (
        <Button label="Use my current location" variant="link" onPress={useCurrentLocation} />
      ) : null}

      <LocationMapModal
        visible={mapModalVisible}
        latitude={mapCoords.latitude}
        longitude={mapCoords.longitude}
        onClose={() => setMapModalVisible(false)}
        onConfirm={setPinOverride}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  field: { gap: space.sm },
  label: { ...type.labelSm, color: colors.ink },
  caption: { ...type.caption, color: colors.mutedAlt },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    paddingHorizontal: space.xxl,
    paddingVertical: space.sm,
    minHeight: 52,
    borderRadius: radius.pill,
    borderWidth: border.base,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
  },
  toggleTextBlock: { flex: 1 },
  toggleText: { ...type.bodySm, fontFamily: fonts.bold, color: colors.ink },
  go: { ...type.label, fontFamily: fonts.black, color: colors.greenText },
})
