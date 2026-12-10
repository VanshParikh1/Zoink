import React, { useEffect, useMemo, useState } from 'react'
import { Alert, StyleSheet, Switch, Text, View } from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import * as Location from 'expo-location'
import { haptics } from '../utils/haptics'
import { useNavigation } from '@react-navigation/native'
import { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { LISTING_PHOTOS_MAX, universityForEmail } from '@zoink/shared'
import { RootStackParamList } from '../navigation'
import { createListing, setAvailability, uploadListingImage } from '../services/listingsApi'
import { queryClient } from '../services/queryClient'
import { colors } from '../theme/colors'
import { border, radius, space } from '../theme/tokens'
import { fonts, type } from '../theme/typography'
import PickupLocationField, { Coords, DEFAULT_COORDS } from '../components/PickupLocationField'
import { useAuth } from '../context/AuthContext'
import { getLastCampus, setLastCampus } from '../services/lastCampus'
import Screen from '../components/mockup/Screen'
import Button from '../components/mockup/Button'
import TextField from '../components/mockup/TextField'
import ListingForm, { ListingFormErrors, ListingFormHeader } from '../components/mockup/ListingForm'
import { toast } from '../services/toast'
import { useSubmit } from '../hooks/useSubmit'
import { validateListing } from '../utils/formValidation'
import { useGoBack } from '../navigation/useGoBack'

type Nav = NativeStackNavigationProp<RootStackParamList>

type FormData = {
  title: string
  category: string
  description: string
  dailyPrice: string
  itemValue: string
  deposit: string
  availableNow: boolean
  city: string
}

const DEFAULT_CITY = 'Toronto'
const MIN_PHOTOS = 1

export default function CreateListingScreen() {
  const nav = useNavigation<Nav>()
  const goBack = useGoBack()
  const [photos, setPhotos] = useState<string[]>([])
  const [errors, setErrors] = useState<ListingFormErrors>({})
  const [formData, setFormData] = useState<FormData>({
    title: '',
    category: '',
    description: '',
    dailyPrice: '',
    itemValue: '',
    deposit: '',
    availableNow: true,
    city: DEFAULT_CITY,
  })
  const { user } = useAuth()
  // The lender's school, from their student email; null hides the campus options.
  const campus = universityForEmail(user?.email)
  const [onCampus, setOnCampus] = useState(false)
  const [meetsOnCampus, setMeetsOnCampus] = useState(false)
  // Starts at the campus picked last time, so it stays one tap.
  const [campusSite, setCampusSite] = useState<string | null>(null)
  useEffect(() => {
    getLastCampus(user?.id).then((last) => last && setCampusSite((current) => current ?? last))
  }, [user?.id])
  const [effectiveCoords, setEffectiveCoords] = useState<Coords | null>(null)

  useEffect(() => {
    nav.setOptions({ gestureEnabled: false })
    return () => nav.setOptions({ gestureEnabled: true })
  }, [nav])

  const parsedDailyPrice = useMemo(() => Number.parseFloat(formData.dailyPrice || '0') || 0, [formData.dailyPrice])
  const parsedItemValue = useMemo(() => Number.parseFloat(formData.itemValue || '0') || 0, [formData.itemValue])
  const parsedDeposit = useMemo(() => Number.parseFloat(formData.deposit || '0') || 0, [formData.deposit])

  function updateForm<K extends keyof FormData>(key: K, value: FormData[K]) {
    setFormData((current) => ({ ...current, [key]: value }))
    // Editing a field clears its own error; the rest wait for the next submit.
    setErrors((current) => (key in current ? { ...current, [key]: undefined } : current))
  }

  async function handlePickPhoto() {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (!permission.granted) {
        Alert.alert('Permission needed', 'Please allow access to your photo library.')
        return
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: false,
        quality: 0.8,
      })

      if (result.canceled || !result.assets[0]?.uri) return

      haptics.success()
      const nextUri = result.assets[0].uri
      setPhotos((current) => (current.includes(nextUri) ? current : [...current, nextUri].slice(0, LISTING_PHOTOS_MAX)))
      setErrors((current) => ({ ...current, photos: undefined }))
    } catch {
      toast.error("Couldn't open your photo library. Please try again.")
    }
  }

  function removePhoto(uri: string) {
    haptics.press()
    setPhotos((current) => current.filter((photo) => photo !== uri))
  }

  // One message per field, shown under that field (utils/formValidation.ts).
  function validate(): ListingFormErrors {
    // An "On campus" listing takes its campus's city, so City isn't asked.
    return validateListing(onCampus ? { ...formData, city: DEFAULT_CITY } : formData, { photoCount: photos.length, minPhotos: MIN_PHOTOS })
  }

  async function geocodeTypedCity() {
    const query = formData.city.trim()
    if (!query) return null

    try {
      const [result] = await Location.geocodeAsync(query)
      if (!result) return null
      return { latitude: result.latitude, longitude: result.longitude }
    } catch {
      return null
    }
  }

  // Guarded: a second tap while it posts is dropped (two listings otherwise).
  const [handleGoLive, loading] = useSubmit(async () => {
    const nextErrors = validate()
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      haptics.error()
      return
    }

    try {
      const details = {
        title: formData.title.trim(),
        description: formData.description.trim(),
        category: formData.category,
        dailyPrice: parsedDailyPrice,
        itemValue: formData.itemValue.trim() ? parsedItemValue : undefined,
        depositAmount: formData.deposit.trim() ? parsedDeposit : undefined,
      }
      // "On campus" sends no location: the server uses the lender's campus.
      const coords = onCampus ? null : effectiveCoords ?? (await geocodeTypedCity()) ?? DEFAULT_COORDS
      const listing = await createListing(
        onCampus || !coords
          ? { ...details, pickupOnCampus: true, ...(campusSite ? { campusSite } : {}) }
          : {
              ...details,
              city: formData.city.trim(),
              latitude: coords.latitude,
              longitude: coords.longitude,
              // Sent only when on, so a server from before campus pickup takes it too.
              ...(campus && meetsOnCampus ? { meetsOnCampus: true, ...(campusSite ? { campusSite } : {}) } : {}),
            }
      )

      if (listing.campusSite) setLastCampus(user?.id, listing.campusSite)

      if (!formData.availableNow) {
        await setAvailability(listing.id, false)
      }

      // Keep the listing live even if a photo upload fails, but say so.
      let failedUploads = 0
      for (const uri of photos) {
        try {
          await uploadListingImage(listing.id, uri)
        } catch {
          failedUploads += 1
        }
      }

      queryClient.invalidateQueries({ queryKey: ['listings'] })
      if (failedUploads > 0) {
        toast.error(
          `Your listing is up, but ${failedUploads === 1 ? 'a photo' : `${failedUploads} photos`} didn't upload. Add ${failedUploads === 1 ? 'it' : 'them'} from Edit details.`
        )
      } else {
        toast.success('Your listing is live.')
      }
      nav.replace('ListingDetail', { listingId: listing.id })
    } catch (err: any) {
      toast.failure(err, { action: "Couldn't post your listing. Please try again." })
    }
  })

  const hasErrors = Object.values(errors).some(Boolean)

  return (
    <Screen
      keyboardAvoiding
      header={<ListingFormHeader title="Your stuff earns while you're in class." onBack={goBack} />}
      footer={
        <View style={styles.footer}>
          {/* Its line is always there, so the button doesn't jump when it shows. */}
          <Text style={styles.error} numberOfLines={1}>
            {hasErrors ? 'Fix the highlighted fields to list your item.' : ''}
          </Text>
          <Button label="List it" onPress={handleGoLive} loading={loading} />
        </View>
      }
    >
      <ListingForm
        photos={photos.map((uri) => ({ key: uri, uri, onRemove: () => removePhoto(uri) }))}
        photoMin={MIN_PHOTOS}
        photoMax={LISTING_PHOTOS_MAX}
        onAddPhoto={() => {
          haptics.tap()
          handlePickPhoto()
        }}
        title={formData.title}
        onTitle={(v) => updateForm('title', v)}
        category={formData.category}
        onCategory={(v) => updateForm('category', v)}
        description={formData.description}
        onDescription={(v) => updateForm('description', v)}
        dailyPrice={formData.dailyPrice}
        onDailyPrice={(v) => updateForm('dailyPrice', v)}
        deposit={formData.deposit}
        onDeposit={(v) => updateForm('deposit', v)}
        itemValue={formData.itemValue}
        onItemValue={(v) => updateForm('itemValue', v)}
        errors={errors}
      >
        <View style={styles.field}>
          <Text style={styles.label}>Availability</Text>
          <View style={styles.toggleRow}>
            <Text style={styles.toggleText}>{formData.availableNow ? 'Live as soon as you list it' : 'Keep paused for now'}</Text>
            <Switch
              value={formData.availableNow}
              onValueChange={(value) => {
                haptics.tap()
                updateForm('availableNow', value)
              }}
              trackColor={{ false: colors.tan, true: colors.green }}
              ios_backgroundColor={colors.tan}
              accessibilityLabel="Available now"
            />
          </View>
        </View>

        <PickupLocationField
          campus={campus}
          onCampus={onCampus}
          onChangeOnCampus={(value) => {
            setOnCampus(value)
            if (value) setMeetsOnCampus(false)
            setErrors((current) => (current.city ? { ...current, city: undefined } : current))
          }}
          meetsOnCampus={meetsOnCampus}
          onChangeMeetsOnCampus={setMeetsOnCampus}
          campusSite={campusSite}
          onChangeCampusSite={setCampusSite}
          onCoords={setEffectiveCoords}
          onCity={(city) => updateForm('city', city)}
        />

        {!onCampus ? (
          <TextField
            label="City"
            placeholder="e.g. Toronto"
            value={formData.city}
            onChangeText={(value) => updateForm('city', value)}
            kind="city"
            maxLength={60}
            returnKeyType="done"
            error={errors.city}
            validated
          />
        ) : null}
      </ListingForm>

    </Screen>
  )
}

const styles = StyleSheet.create({
  footer: { gap: space.sm },
  field: { gap: space.sm },
  label: { ...type.labelSm, color: colors.ink },
  caption: { ...type.caption, color: colors.mutedAlt },
  error: { ...type.caption, color: colors.danger, textAlign: 'center', minHeight: type.caption.lineHeight },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    paddingHorizontal: space.xxl,
    minHeight: 52,
    borderRadius: radius.pill,
    borderWidth: border.base,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
  },
  toggleText: { ...type.bodySm, fontFamily: fonts.bold, color: colors.ink, flex: 1 },
})
