import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, StyleSheet, Text, View } from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import * as Location from 'expo-location'
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { LISTING_PHOTOS_MAX, universityForEmail } from '@zoink/shared'
import { RootStackParamList } from '../navigation'
import { getListing, updateListing, uploadListingImage, deleteListingImage } from '../services/listingsApi'
import { Listing } from '../types'
import { queryKeys } from '../services/queryKeys'
import { colors } from '../theme/colors'
import { space } from '../theme/tokens'
import { type } from '../theme/typography'
import { fillImageUrl } from '../utils/cloudinaryImage'
import Screen from '../components/mockup/Screen'
import Button from '../components/mockup/Button'
import TextField from '../components/mockup/TextField'
import ListingForm, { ListingFormErrors, ListingFormHeader } from '../components/mockup/ListingForm'
import { toast } from '../services/toast'
import { DetailFallbackScreen, DetailLoadingScreen, isWaitingOffline, LISTING_UNAVAILABLE } from '../components/LoadStates'
import { useSubmit } from '../hooks/useSubmit'
import { hasErrors, validateListing } from '../utils/formValidation'
import { useGoBack } from '../navigation/useGoBack'
import PickupLocationField, { Coords } from '../components/PickupLocationField'
import { useAuth } from '../context/AuthContext'
import { getLastCampus, setLastCampus } from '../services/lastCampus'

type Nav = NativeStackNavigationProp<RootStackParamList>
type Route = RouteProp<RootStackParamList, 'EditListing'>

const PHOTO = 72

export default function EditListingScreen() {
  const nav = useNavigation<Nav>()
  const goBack = useGoBack()
  const route = useRoute<Route>()
  const listingId = route.params.listingId

  const queryClient = useQueryClient()
  const listingQuery = useQuery({ queryKey: queryKeys.listing(listingId), queryFn: () => getListing(listingId) })
  const listing = listingQuery.data ?? null
  const loading = listingQuery.isPending
  const [uploadingImg, setUploadingImg] = useState(false)

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('')
  const [dailyPrice, setDailyPrice] = useState('')
  const [itemValue, setItemValue] = useState('')
  const [deposit, setDeposit] = useState('')
  const [city, setCity] = useState('')
  const [onCampus, setOnCampus] = useState(false)
  const [meetsOnCampus, setMeetsOnCampus] = useState(false)
  const [campusSite, setCampusSite] = useState<string | null>(null)
  const [areaCoords, setAreaCoords] = useState<Coords | null>(null)
  const [errors, setErrors] = useState<ListingFormErrors>({})
  const { user } = useAuth()
  // The lender's school, from their student email. A listing already set to
  // a campus keeps showing it even if the email doesn't say.
  const campus = universityForEmail(user?.email) ?? listing?.campus ?? null

  // The form starts from the listing as loaded; later refetches (a new
  // photo) don't overwrite what's being typed.
  const formFilled = useRef(false)
  useEffect(() => {
    if (!listing || formFilled.current) return
    formFilled.current = true
    setTitle(listing.title)
    setDescription(listing.description)
    setCategory(listing.category)
    setDailyPrice(String(Number(listing.dailyPrice)))
    setItemValue(Number(listing.itemValue) ? String(Number(listing.itemValue)) : '')
    setDeposit(Number(listing.depositAmount) ? String(Number(listing.depositAmount)) : '')
    setCity(listing.city)
    setOnCampus(listing.pickupOnCampus === true)
    setMeetsOnCampus(listing.meetsOnCampus === true)
    if (listing.campusSite) setCampusSite(listing.campusSite)
    else getLastCampus(user?.id).then((last) => last && setCampusSite((current) => current ?? last))
  }, [listing, user?.id])

  const wasOnCampus = listing?.pickupOnCampus === true
  const movingOffCampus = wasOnCampus && !onCampus
  // Memoized so the map keeps its starting spot across re-renders.
  const savedCoords = useMemo(
    () => (listing && !wasOnCampus ? { latitude: listing.latitude, longitude: listing.longitude } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listing?.id, wasOnCampus]
  )
  // A My-area spot moved on the map or by search (not just the saved one).
  const areaMoved =
    !onCampus &&
    !movingOffCampus &&
    areaCoords !== null &&
    savedCoords !== null &&
    (areaCoords.latitude !== savedCoords.latitude || areaCoords.longitude !== savedCoords.longitude)

  /** Where an own-area pickup goes when the listing moves off campus. */
  async function offCampusCoords(): Promise<Coords | null> {
    if (areaCoords) return areaCoords
    try {
      const [result] = await Location.geocodeAsync(city.trim())
      return result ? { latitude: result.latitude, longitude: result.longitude } : null
    } catch {
      return null
    }
  }

  // Anything showing this listing (lists, its page) picks the change up.
  function listingChanged() {
    queryClient.invalidateQueries({ queryKey: ['listings'] })
  }

  // Guarded: a second tap while it saves is dropped.
  const [handleSave, saving] = useSubmit(async () => {
    // One message per field, under that field (utils/formValidation.ts).
    const next = validateListing({ title, category, description, dailyPrice, deposit, itemValue, city: onCampus ? listing?.city || 'Toronto' : city })
    setErrors(next)
    if (hasErrors(next)) return

    const price = parseFloat(dailyPrice)
    const parsedDeposit = deposit.trim() ? parseFloat(deposit) : 0
    const parsedItemValue = itemValue.trim() ? parseFloat(itemValue) : 0

    // Campus fields go only when they change; moving off campus needs a spot.
    const campusOn = onCampus || meetsOnCampus
    const campusChanged =
      onCampus !== wasOnCampus ||
      meetsOnCampus !== (listing?.meetsOnCampus === true) ||
      (campusOn && campusSite !== null && campusSite !== (listing?.campusSite ?? null))
    let offCampus: Coords | null = null
    if (movingOffCampus) {
      offCampus = await offCampusCoords()
      if (!offCampus) {
        toast.error('Set your pickup area on the map, or check the city, to move this listing off campus.')
        return
      }
    }

    try {
      const updated = await updateListing(listingId, {
        title: title.trim(),
        description: description.trim(),
        category,
        dailyPrice: price,
        itemValue: itemValue.trim() ? parsedItemValue : undefined,
        depositAmount: deposit.trim() ? parsedDeposit : 0,
        ...(onCampus ? {} : { city: city.trim() }),
        ...(campusChanged
          ? {
              pickupOnCampus: onCampus,
              meetsOnCampus: onCampus ? false : meetsOnCampus,
              ...(campusOn && campusSite ? { campusSite } : {}),
            }
          : {}),
        ...(offCampus ? { latitude: offCampus.latitude, longitude: offCampus.longitude } : {}),
        ...(areaMoved && areaCoords ? { latitude: areaCoords.latitude, longitude: areaCoords.longitude } : {}),
      })
      queryClient.setQueryData(queryKeys.listing(listingId), updated)
      if (updated.campusSite) setLastCampus(user?.id, updated.campusSite)
      listingChanged()

      toast.success('Listing updated.')
      nav.navigate('ListingDetail', { listingId })
    } catch (err: any) {
      toast.failure(err, { action: "Couldn't save your changes. Please try again." })
    }
  })

  async function handleAddPhoto() {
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

      if (result.canceled || !result.assets[0]) return

      setUploadingImg(true)

      await uploadListingImage(listingId, result.assets[0].uri)
      // Re-fetch from backend so the UI shows the real persisted Cloudinary URL
      await queryClient.invalidateQueries({ queryKey: queryKeys.listing(listingId) })
      listingChanged()
    } catch (err) {
      toast.failure(err, { action: "Couldn't upload that photo. Please try again." })
    } finally {
      setUploadingImg(false)
    }
  }

  async function handleRemovePhoto(imageId: string) {
    Alert.alert('Remove photo?', 'This will delete the photo permanently.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteListingImage(listingId, imageId)
            queryClient.setQueryData<Listing>(queryKeys.listing(listingId), (prev) =>
              prev ? { ...prev, images: prev.images.filter((image) => image.id !== imageId) } : prev
            )
            listingChanged()
          } catch (err) {
            toast.failure(err, { action: "Couldn't remove that photo. Please try again." })
          }
        },
      },
    ])
  }

  if (loading && !isWaitingOffline(listingQuery)) return <DetailLoadingScreen title="Edit listing" />
  if (!listing) {
    return <DetailFallbackScreen query={listingQuery} title="Edit listing" what="this listing" unavailable={LISTING_UNAVAILABLE} />
  }

  const formHasErrors = hasErrors(errors)
  // Editing a field clears its own error; the rest wait for the next save.
  const edit = (field: keyof ListingFormErrors, set: (v: string) => void) => (v: string) => {
    set(v)
    setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current))
  }

  return (
    <Screen
      keyboardAvoiding
      header={<ListingFormHeader title="Edit listing" onBack={goBack} />}
      footer={
        <View style={styles.footer}>
          {/* Its line is always there, so the button doesn't jump when it shows. */}
          <Text style={styles.error} numberOfLines={1}>
            {formHasErrors ? 'Fix the highlighted fields to save.' : ''}
          </Text>
          <Button label="Save changes" onPress={handleSave} loading={saving} />
        </View>
      }
    >
      <ListingForm
        photos={(listing?.images ?? []).map((image) => ({
          key: image.id,
          uri: fillImageUrl(image.url, { width: PHOTO, height: PHOTO }) ?? image.url,
          onRemove: () => handleRemovePhoto(image.id),
        }))}
        // Edit never required a photo; the backend caps every listing at LISTING_PHOTOS_MAX.
        photoMin={0}
        photoMax={LISTING_PHOTOS_MAX}
        onAddPhoto={handleAddPhoto}
        addingPhoto={uploadingImg}
        title={title}
        onTitle={edit('title', setTitle)}
        category={category}
        onCategory={edit('category', setCategory)}
        description={description}
        onDescription={edit('description', setDescription)}
        dailyPrice={dailyPrice}
        onDailyPrice={edit('dailyPrice', setDailyPrice)}
        deposit={deposit}
        onDeposit={edit('deposit', setDeposit)}
        itemValue={itemValue}
        onItemValue={edit('itemValue', setItemValue)}
        errors={errors}
      >
        <PickupLocationField
          campus={campus}
          onCampus={onCampus}
          onChangeOnCampus={(value) => {
            setOnCampus(value)
            if (value) setMeetsOnCampus(false)
          }}
          meetsOnCampus={meetsOnCampus}
          onChangeMeetsOnCampus={setMeetsOnCampus}
          campusSite={campusSite}
          onChangeCampusSite={setCampusSite}
          // My area: the map starts at the listing's saved spot (a listing
          // leaving campus starts from the device, as on Create).
          initialCoords={savedCoords}
          onCoords={setAreaCoords}
          onCity={setCity}
        />
        {!onCampus ? (
          <TextField
            label="City"
            placeholder="e.g. Toronto"
            kind="city"
            value={city}
            onChangeText={edit('city', setCity)}
            maxLength={60}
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
  error: { ...type.caption, color: colors.danger, textAlign: 'center', minHeight: type.caption.lineHeight },
})
