import React, { useEffect, useRef, useState } from 'react'
import { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollView, StyleSheet, Text, View } from 'react-native'
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native'
import { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { RootStackParamList } from '../navigation'
import { useAuth } from '../context/AuthContext'
import { markGuideSeen } from '../services/guideState'
import { GUIDES } from '../config/howZoinkWorks'
import { haptics } from '../utils/haptics'
import { colors } from '../theme/colors'
import { radius, space } from '../theme/tokens'
import { type } from '../theme/typography'
import Screen from '../components/mockup/Screen'
import ScreenHeader from '../components/mockup/ScreenHeader'
import Card from '../components/mockup/Card'
import Button from '../components/mockup/Button'
import GuideVisual from '../components/GuideVisual'

type Nav = NativeStackNavigationProp<RootStackParamList>
type Route = RouteProp<RootStackParamList, 'HowZoinkWorksGuide'>

/** One walkthrough (renting or lending) as swipeable cards, ending on a CTA. */
export default function HowZoinkWorksGuideScreen() {
  const nav = useNavigation<Nav>()
  const { params } = useRoute<Route>()
  const { user } = useAuth()
  const guide = GUIDES[params.guide] ?? GUIDES.renting
  const last = guide.cards.length - 1

  const scrollRef = useRef<ScrollView>(null)
  const [pageWidth, setPageWidth] = useState(0)
  const [index, setIndex] = useState(0)

  // Reaching the last card counts as going through the guide.
  useEffect(() => {
    if (index === last && user?.id) markGuideSeen(user.id, params.guide)
  }, [index, last, params.guide, user?.id])

  function goTo(next: number) {
    const clamped = Math.max(0, Math.min(last, next))
    haptics.tap()
    setIndex(clamped)
    scrollRef.current?.scrollTo({ x: clamped * pageWidth, animated: true })
  }

  function onScrollEnd(e: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!pageWidth) return
    setIndex(Math.max(0, Math.min(last, Math.round(e.nativeEvent.contentOffset.x / pageWidth))))
  }

  function finish() {
    haptics.press()
    // Closes the guide (and the picker under it) first, so Back from where
    // the button leads doesn't land in the guide again.
    if (params.guide === 'lending') {
      nav.popTo('MainApp')
      nav.navigate('CreateListing')
    } else {
      nav.popTo('MainApp', { tab: 'Search' })
    }
  }

  return (
    <Screen
      scroll={false}
      header={<ScreenHeader title={guide.title} back />}
      contentStyle={styles.content}
      footer={
        <View style={styles.footer}>
          <View style={styles.dots} accessibilityLabel={`Step ${index + 1} of ${guide.cards.length}`}>
            {guide.cards.map((card, i) => (
              <View key={card.title} style={[styles.dot, i === index ? styles.dotActive : null]} />
            ))}
          </View>
          {index < last ? (
            <View style={styles.buttons}>
              {index > 0 ? (
                <Button label="Back" variant="secondary" onPress={() => goTo(index - 1)} style={styles.flex} />
              ) : (
                <Button label="Skip" variant="secondary" onPress={() => goTo(last)} style={styles.flex} />
              )}
              <Button label="Next" onPress={() => goTo(index + 1)} style={styles.flex} />
            </View>
          ) : (
            <View style={styles.finish}>
              <Button label={guide.cta} variant="zoink" onPress={finish} />
              <Button label="Done" variant="link" onPress={() => nav.goBack()} />
              <Text style={styles.footnote}>Find this guide anytime in Profile › Help.</Text>
            </View>
          )}
        </View>
      }
    >
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onLayout={(e: LayoutChangeEvent) => setPageWidth(e.nativeEvent.layout.width)}
        onMomentumScrollEnd={onScrollEnd}
        style={styles.pager}
      >
        {pageWidth > 0
          ? guide.cards.map((card, i) => (
            <ScrollView
              key={card.title}
              style={{ width: pageWidth }}
              contentContainerStyle={styles.page}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
            >
              <Card radius="hero" shadow="lg" padding={space.screen} rotate={i % 2 === 0 ? -1 : 1} contentStyle={styles.card}>
                <GuideVisual kind={card.visual} />
                <Text style={styles.step}>Step {i + 1} of {guide.cards.length}</Text>
                <Text style={styles.title}>{card.title}</Text>
                <Text style={styles.body}>{card.body}</Text>
              </Card>
            </ScrollView>
          ))
          : null}
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 0,
  },
  pager: {
    flex: 1,
  },
  page: {
    flexGrow: 1,
    paddingHorizontal: space.screen + space.xs,
    paddingVertical: space.xxl,
    justifyContent: 'center',
  },
  card: {
    alignItems: 'center',
    gap: space.md,
  },
  step: {
    ...type.eyebrow,
    color: colors.greenText,
  },
  title: {
    ...type.h2,
    color: colors.ink,
    textAlign: 'center',
  },
  body: {
    ...type.body,
    color: colors.muted,
    textAlign: 'center',
  },
  footer: {
    gap: space.xxl,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: space.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.tan,
    borderWidth: 1.5,
    borderColor: colors.ink,
  },
  dotActive: {
    width: 24,
    backgroundColor: colors.green,
  },
  buttons: {
    flexDirection: 'row',
    gap: space.md,
  },
  flex: {
    flex: 1,
  },
  finish: {
    gap: space.sm,
    alignItems: 'stretch',
  },
  footnote: {
    ...type.caption,
    color: colors.mutedAlt,
    textAlign: 'center',
  },
})
