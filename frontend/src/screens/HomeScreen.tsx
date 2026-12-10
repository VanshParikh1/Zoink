import React, { useCallback, useEffect, useRef, useState } from 'react'
import { FlatList, LayoutChangeEvent, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { haptics } from '../utils/haptics'
import * as Location from 'expo-location'
import Feather from '@expo/vector-icons/Feather'
import { useNavigation } from '@react-navigation/native'
import { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { RootStackParamList } from '../navigation'
import type { ListingCardItem } from '@zoink/shared'
import { useQueryClient } from '@tanstack/react-query'
import { browseListingsPage } from '../services/listingsApi'
import { queryKeys } from '../services/queryKeys'
import { usePagedList } from '../hooks/usePagedList'
import { userMessage } from '../utils/userMessage'
import { useTabLoad } from '../context/MainTabContext'
import { colors } from '../theme/colors'
import { radius, space } from '../theme/tokens'
import { type } from '../theme/typography'
import { LISTING_CATEGORIES } from '../config/categories'
import { useTabBarClearance } from '../components/mockup/tabBarMetrics'
import Screen from '../components/mockup/Screen'
import LogoPill from '../components/mockup/LogoPill'
import HighlightText from '../components/mockup/HighlightText'
import TextField from '../components/mockup/TextField'
import CategoryChips from '../components/mockup/CategoryChips'
import Card from '../components/mockup/Card'
import IconButton from '../components/mockup/IconButton'
import ListingGridCard from '../components/mockup/ListingGridCard'
import StatePanel from '../components/mockup/StatePanel'
import { markStartup, useScrollPerfProbe, useRenderProbe } from '../utils/perfMarks'
import { prefetchListingHero } from '../utils/cloudinaryImage'
import { LoadFailedPanel } from '../components/LoadStates'
import PullToRefresh from '../components/PullToRefresh'
import InkCard from '../components/mockup/InkCard'
import { useAuth } from '../context/AuthContext'
import { dismissGuideBanner, GuideKind, useGuideState } from '../services/guideState'
import { toast } from '../services/toast'

type Nav = NativeStackNavigationProp<RootStackParamList>

const DEFAULT_COORDS = { latitude: 43.6532, longitude: -79.3832 }
const DEFAULT_RADIUS_KM = 5000
const LAST_FIX_MAX_AGE_MS = 10 * 60_000
const HOME_CATEGORIES = ['All', ...LISTING_CATEGORIES]
const SKELETON_COUNT = 4

// Listing grid: two equal columns. Each cell includes its card's hard-shadow
// padding, so the right column's shadow lands inside the screen gutter.
const GRID_COLUMNS = 2
const COLUMN_GAP = space.lg
const ROW_GAP = space.xl

// "Need it once? Zoink it." in h1 (32) measures about 280pt, so it fits on one
// line on a 375pt phone (335pt inside the gutters). Anything narrower drops to
// 24 instead of wrapping.
const HEADLINE_COMPACT_BELOW = 360
const HEADLINE_COMPACT_SIZE = 24

type QuickAction = { label: string; icon: keyof typeof Feather.glyphMap; route: 'CreateListing' | 'MyListings' | 'BookingHistory' | 'BookingRequests' }

const GUIDE_BUTTONS: { kind: GuideKind; label: string; icon: keyof typeof Feather.glyphMap }[] = [
  { kind: 'lending', label: 'Lending', icon: 'dollar-sign' },
  { kind: 'renting', label: 'Renting', icon: 'shopping-bag' },
]

const QUICK_ACTIONS: QuickAction[] = [
  { label: 'List item', icon: 'plus', route: 'CreateListing' },
  { label: 'My listings', icon: 'package', route: 'MyListings' },
  { label: 'Bookings', icon: 'calendar', route: 'BookingHistory' },
  { label: 'Requests', icon: 'inbox', route: 'BookingRequests' },
]

export default function HomeScreen() {
  useRenderProbe('home')
  const tabBarClearance = useTabBarClearance()
  const nav = useNavigation<Nav>()
  const { width } = useWindowDimensions()
  const compactHeadline = width < HEADLINE_COMPACT_BELOW

  const queryClient = useQueryClient()
  const { user } = useAuth()
  const guideState = useGuideState(user?.id)
  // Shows until it's dismissed or both guides have been gone through.
  const showGuideBanner =
    Boolean(user?.id) && guideState.loaded && !guideState.bannerDismissed && !(guideState.seen.renting && guideState.seen.lending)

  function hideGuideBanner() {
    if (!user?.id) return
    haptics.tap()
    dismissGuideBanner(user.id)
    toast.info('No problem. "How to Zoink it" is always in Profile › Your Zoink.')
  }

  // Null until the first visit has resolved a location (or fallen back).
  const [coords, setCoords] = useState<typeof DEFAULT_COORDS | null>(null)
  const [listWidth, setListWidth] = useState(0)
  const scrollProbe = useScrollPerfProbe('home-grid')
  const cellWidth = listWidth
    ? Math.floor((listWidth - space.screen * 2 - COLUMN_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS)
    : 0

  const browseParams = coords ? { lat: coords.latitude, lng: coords.longitude, radius: DEFAULT_RADIUS_KM } : null
  const browseKey = queryKeys.browse(browseParams ?? {})
  const fetchPage = useCallback(
    (cursor: string | undefined) => browseListingsPage(browseParams!, cursor),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [coords]
  )
  const feed = usePagedList<ListingCardItem>(browseKey, fetchPage, { enabled: coords !== null, refreshOnFocus: false })
  const listings = feed.items
  const loading = coords === null || feed.loading
  // A refresh that failed while listings are on screen: a line above them.
  const refreshError = feed.error ? userMessage(feed.error, { action: "Couldn't refresh listings. Pull down to try again." }) : ''

  useEffect(() => {
    if (listings.length > 0) markStartup('home-content')
  }, [listings.length > 0])

  const resolveLocation = useCallback(async () => {
    try {
      const permission = await Location.requestForegroundPermissionsAsync()
      if (permission.status !== 'granted') {
        setCoords(DEFAULT_COORDS)
        return
      }
      // A fix from the last few minutes answers at once; a fresh one (which
      // can take seconds) only when there's none. Listings wait on this.
      const position =
        (await Location.getLastKnownPositionAsync({ maxAge: LAST_FIX_MAX_AGE_MS })) ??
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }))
      setCoords({ latitude: position.coords.latitude, longitude: position.coords.longitude })
    } catch {
      setCoords(DEFAULT_COORDS)
    }
  }, [])

  // The first visit resolves location (which starts the load); coming back
  // to the tab after another screen was on top refreshes it if it's stale.
  const locationResolved = useRef(false)
  useTabLoad('Home', useCallback(() => {
    if (locationResolved.current) {
      queryClient.refetchQueries({ queryKey: ['listings', 'browse'], type: 'active', stale: true })
    } else {
      locationResolved.current = true
      resolveLocation()
    }
  }, [queryClient, resolveLocation]))

  const onRefresh = feed.refresh

  // Home has no search or category filter of its own: both hand off to the
  // Search tab, which owns that logic.
  const openSearch = (category?: string) => {
    haptics.tap()
    nav.navigate('MainApp', { tab: 'Search', searchCategory: category })
  }

  const header = (
    <View style={styles.header}>
      <View style={styles.padded}>
        <View style={styles.topRow}>
          <LogoPill size="md" />
        </View>

        <View style={styles.headlineRow}>
          <Text style={[styles.headline, compactHeadline && styles.headlineCompact]}>Need it once? </Text>
          <HighlightText style={[styles.headline, compactHeadline && styles.headlineCompact]}>Zoink it.</HighlightText>
        </View>

        <Pressable onPress={() => openSearch()} accessibilityRole="search" accessibilityLabel="Search near you">
          <View pointerEvents="none">
            <TextField
              label="Search near you"
              placeholder="Cameras, speakers, tools…"
              editable={false}
              leftIcon={<Feather name="search" size={18} color={colors.mutedAlt} />}
            />
          </View>
        </Pressable>

        {showGuideBanner ? (
          <InkCard style={styles.guideBanner}>
            <View style={styles.guideTop}>
              <Text style={styles.guideEyebrow}>How to Zoink</Text>
              <Pressable onPress={hideGuideBanner} hitSlop={12} accessibilityRole="button" accessibilityLabel="Hide the guides">
                <Feather name="x" size={20} color={colors.onInkMuted} />
              </Pressable>
            </View>
            <View style={styles.guideActions}>
              {GUIDE_BUTTONS.map(({ kind, label, icon }) => {
                const seen = guideState.seen[kind]
                return (
                  <Pressable
                    key={kind}
                    style={({ pressed }) => [styles.guideTile, seen ? styles.guideTileSeen : null, pressed ? styles.guideTilePressed : null]}
                    accessibilityRole="button"
                    accessibilityLabel={seen ? `${label} guide, done` : `${label} guide`}
                    onPress={() => {
                      haptics.tap()
                      nav.navigate('HowZoinkWorksGuide', { guide: kind })
                    }}
                  >
                    <Feather name={seen ? 'check' : icon} size={18} color={colors.ink} />
                    <View style={styles.flexShrink}>
                      <Text style={styles.guideTileTitle} numberOfLines={1}>{label}</Text>
                      <Text style={styles.guideTileSub} numberOfLines={1}>{seen ? 'Done' : 'Guide'}</Text>
                    </View>
                  </Pressable>
                )
              })}
            </View>
          </InkCard>
        ) : null}
      </View>

      <CategoryChips
        categories={HOME_CATEGORIES}
        selected="All"
        onSelect={(category) => {
          if (category !== 'All') openSearch(category)
        }}
      />

      <View style={styles.padded}>
        <Card contentStyle={styles.quickCard}>
          <Text style={styles.quickEyebrow}>Peer-to-peer rentals</Text>
          <Text style={styles.quickTitle}>Your campus marketplace</Text>
          <View style={styles.quickRow}>
            {QUICK_ACTIONS.map((action) => (
              <View key={action.route} style={styles.quickAction}>
                <IconButton
                  accessibilityLabel={action.label}
                  onPress={() => {
                    if (action.route === 'CreateListing') haptics.press()
                    else haptics.tap()
                    nav.navigate(action.route)
                  }}
                >
                  <Feather name={action.icon} size={20} color={colors.ink} />
                </IconButton>
                <Text style={styles.quickLabel}>{action.label}</Text>
              </View>
            ))}
          </View>
        </Card>

        <Text style={styles.sectionTitle}>Near you</Text>
        {refreshError && listings.length > 0 ? <Text style={styles.inlineError}>{refreshError}</Text> : null}
      </View>
    </View>
  )

  const emptyState = loading ? (
    <View style={styles.skeletonGrid}>
      {cellWidth > 0
        ? Array.from({ length: SKELETON_COUNT }, (_, i) => <ListingGridCard.Skeleton key={i} width={cellWidth} />)
        : null}
    </View>
  ) : feed.error || feed.offline ? (
    <LoadFailedPanel error={feed.error} offline={feed.offline} what="listings near you" onRetry={feed.retry} />
  ) : (
    <StatePanel
      title="Nothing listed near you yet."
      body="Be the first: list something you own and earn from it. Pull down to check again later."
      action={{ label: 'List an item', onPress: () => nav.navigate('CreateListing'), variant: 'primary' }}
    />
  )

  const openListing = useCallback((listing: ListingCardItem) => {
    haptics.tap()
    prefetchListingHero(listing.images[0]?.url)
    nav.navigate('ListingDetail', { listingId: listing.id })
  }, [nav])

  const renderItem = useCallback(
    ({ item }: { item: ListingCardItem }) =>
      cellWidth > 0 ? <GridCell listing={item} width={cellWidth} onOpen={openListing} /> : null,
    [cellWidth, openListing]
  )

  // Next page loading: a row of placeholder cards under the grid.
  const footer = feed.loadingMore && cellWidth > 0 ? (
    <View style={[styles.skeletonGrid, styles.footerRow]}>
      {Array.from({ length: GRID_COLUMNS }, (_, i) => <ListingGridCard.Skeleton key={i} width={cellWidth} />)}
    </View>
  ) : null

  return (
    <Screen glow="topLeft" scroll={false} contentStyle={styles.screenContent}>
      <FlatList
        data={loading ? [] : listings}
        keyExtractor={keyExtractor}
        numColumns={GRID_COLUMNS}
        columnWrapperStyle={styles.gridRow}
        onLayout={(e: LayoutChangeEvent) => setListWidth(e.nativeEvent.layout.width)}
        renderItem={renderItem}
        // Rows are two tall photo cards. FlatList's defaults mount 10 cells per
        // batch and keep 21 screens' worth around; here new rows mount in
        // slices of two, and about three screens stay rendered.
        initialNumToRender={6}
        maxToRenderPerBatch={4}
        windowSize={7}
        removeClippedSubviews={Platform.OS === 'android'}
        onEndReached={feed.loadMore}
        onEndReachedThreshold={1}
        ListFooterComponent={footer}
        ItemSeparatorComponent={Separator}
        refreshControl={<PullToRefresh refreshing={feed.refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ paddingBottom: tabBarClearance + space.xxl }}
        ListHeaderComponent={header}
        ListEmptyComponent={<View style={styles.padded}>{emptyState}</View>}
        style={styles.flatList}
        showsVerticalScrollIndicator={false}
        {...scrollProbe}
      />
    </Screen>
  )
}

function keyExtractor(item: ListingCardItem) {
  return item.id
}

/** One grid card; re-renders only when its listing or width changes. */
const GridCell = React.memo(function GridCell({
  listing,
  width,
  onOpen,
}: {
  listing: ListingCardItem
  width: number
  onOpen: (listing: ListingCardItem) => void
}) {
  return <ListingGridCard listing={listing} width={width} onPress={() => onOpen(listing)} />
})

function Separator() {
  return <View style={styles.separator} />
}

const styles = StyleSheet.create({
  screenContent: {
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  flatList: {
    flex: 1,
  },
  header: {
    gap: space.xxl,
    marginBottom: space.lg,
  },
  padded: {
    paddingHorizontal: space.screen,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: space.xxl,
  },
  headlineRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginBottom: space.xxl,
  },
  headline: {
    ...type.h1,
    color: colors.ink,
  },
  headlineCompact: {
    fontSize: HEADLINE_COMPACT_SIZE,
    lineHeight: HEADLINE_COMPACT_SIZE + 4,
    letterSpacing: -1.2,
  },
  guideBanner: {
    marginTop: space.xxl,
  },
  guideTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  guideEyebrow: {
    ...type.eyebrow,
    fontSize: 13,
    lineHeight: 16,
    color: colors.green,
  },
  guideActions: {
    flexDirection: 'row',
    gap: space.md,
  },
  guideTile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.green,
  },
  guideTileSeen: {
    backgroundColor: colors.surface,
  },
  guideTilePressed: {
    opacity: 0.85,
  },
  flexShrink: {
    flexShrink: 1,
  },
  guideTileTitle: {
    ...type.label,
    fontSize: 16,
    lineHeight: 20,
    color: colors.ink,
  },
  guideTileSub: {
    ...type.caption,
    color: colors.ink,
  },
  quickCard: {
    gap: space.sm,
  },
  quickEyebrow: {
    ...type.eyebrow,
    color: colors.greenText,
  },
  quickTitle: {
    ...type.section,
    color: colors.ink,
  },
  quickRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: space.sm,
  },
  quickAction: {
    alignItems: 'center',
    gap: space.xs,
  },
  quickLabel: {
    ...type.labelSm,
    color: colors.ink,
  },
  sectionTitle: {
    ...type.section,
    color: colors.ink,
    marginTop: space.screen,
  },
  inlineError: {
    ...type.labelSm,
    color: colors.danger,
    marginTop: space.xs,
  },
  gridRow: {
    paddingHorizontal: space.screen,
    gap: COLUMN_GAP,
  },
  skeletonGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: COLUMN_GAP,
    rowGap: ROW_GAP,
  },
  footerRow: {
    paddingHorizontal: space.screen,
    marginTop: ROW_GAP,
  },
  separator: {
    height: ROW_GAP,
  },
})
