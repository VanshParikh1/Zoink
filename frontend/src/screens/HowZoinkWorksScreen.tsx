import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { useNavigation } from '@react-navigation/native'
import { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { RootStackParamList } from '../navigation'
import { useAuth } from '../context/AuthContext'
import { GuideKind, useGuideState } from '../services/guideState'
import { GUIDES } from '../config/howZoinkWorks'
import { haptics } from '../utils/haptics'
import { colors } from '../theme/colors'
import { border, radius, space } from '../theme/tokens'
import { type } from '../theme/typography'
import Screen from '../components/mockup/Screen'
import ScreenHeader from '../components/mockup/ScreenHeader'
import HardShadow from '../components/mockup/HardShadow'
import Badge from '../components/mockup/Badge'

type Nav = NativeStackNavigationProp<RootStackParamList>

const ORDER: GuideKind[] = ['renting', 'lending']

/** Picks one of the two walkthroughs. Reached from Profile › Your Zoink › How to Zoink it. */
export default function HowZoinkWorksScreen() {
  const nav = useNavigation<Nav>()
  const { user } = useAuth()
  const guideState = useGuideState(user?.id)

  return (
    <Screen header={<ScreenHeader title="How to Zoink it" back />} contentStyle={styles.content}>
      <Text style={styles.intro}>
        Two quick walkthroughs, about a minute each. Pick the side you're on, or go through both.
      </Text>

      {ORDER.map((kind) => {
        const guide = GUIDES[kind]
        const seen = guideState.seen[kind]
        return (
          <HardShadow
            key={kind}
            pressable
            offset="md"
            radius={radius.cardLg}
            onPress={() => {
              haptics.tap()
              nav.navigate('HowZoinkWorksGuide', { guide: kind })
            }}
            accessibilityRole="button"
            accessibilityLabel={`${guide.title}${seen ? ', seen' : ''}`}
          >
            <View style={styles.card}>
              <View style={styles.iconWrap}>
                <Feather name={guide.icon} size={26} color={colors.ink} />
              </View>
              <View style={styles.cardText}>
                <View style={styles.titleRow}>
                  <Text style={styles.cardTitle}>{guide.title}</Text>
                  {seen ? <Badge label="Seen ✓" variant="lime" /> : null}
                </View>
                <Text style={styles.cardBody}>{guide.tagline}</Text>
                <Text style={styles.cardMeta}>{guide.cards.length} steps</Text>
              </View>
              <Feather name="chevron-right" size={22} color={colors.ink} />
            </View>
          </HardShadow>
        )
      })}

      <Text style={styles.footnote}>You can come back to this anytime from Profile › Your Zoink.</Text>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: {
    gap: space.xxl,
  },
  intro: {
    ...type.body,
    color: colors.muted,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xl,
    padding: space.xxl,
    borderRadius: radius.cardLg,
    borderWidth: border.base,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.green,
    borderWidth: border.base,
    borderColor: colors.ink,
  },
  cardText: {
    flex: 1,
    gap: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  cardTitle: {
    ...type.section,
    color: colors.ink,
  },
  cardBody: {
    ...type.bodySm,
    color: colors.muted,
  },
  cardMeta: {
    ...type.eyebrow,
    color: colors.greenText,
  },
  footnote: {
    ...type.caption,
    color: colors.mutedAlt,
    textAlign: 'center',
  },
})
