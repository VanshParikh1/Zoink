import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { colors } from '../theme/colors'
import { border, radius, space } from '../theme/tokens'
import { fonts, type } from '../theme/typography'
import { SkeletonBlock } from './mockup/Skeleton'

// Small, generic "mini screens" for the How Zoink works guide, drawn from the
// same pieces as the app's loading skeletons (tan blocks on a surface card)
// plus the one accent each step is about. No real data, so they never go
// stale when a screen changes.

export type GuideVisualKind =
  | 'browse'
  | 'request'
  | 'pay'
  | 'pickup'
  | 'return'
  | 'list'
  | 'payouts'
  | 'accept'
  | 'handoff'
  | 'paid'

export default function GuideVisual({ kind }: { kind: GuideVisualKind }) {
  return (
    <View style={styles.frame} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {VISUALS[kind]()}
    </View>
  )
}

function Line({ w, h = 10 }: { w: `${number}%` | number; h?: number }) {
  return <SkeletonBlock width={w} height={h} radius={h / 2} />
}

function Pill({ label, variant = 'green', icon }: { label: string; variant?: 'green' | 'ink' | 'lime' | 'surface'; icon?: keyof typeof Feather.glyphMap }) {
  const bg = { green: colors.green, ink: colors.ink, lime: colors.lime, surface: colors.surface }[variant]
  const fg = variant === 'ink' ? colors.green : colors.ink
  return (
    <View style={[styles.pill, { backgroundColor: bg }, variant === 'ink' ? styles.pillBorderless : null]}>
      {icon ? <Feather name={icon} size={12} color={fg} /> : null}
      <Text style={[styles.pillText, { color: fg }]} numberOfLines={1}>{label}</Text>
    </View>
  )
}

function Button({ label, variant = 'green' }: { label: string; variant?: 'green' | 'ink' | 'secondary' }) {
  const bg = variant === 'green' ? colors.green : variant === 'ink' ? colors.ink : colors.surface
  const fg = variant === 'ink' ? colors.green : colors.ink
  return (
    <View style={[styles.button, { backgroundColor: bg }]}>
      <Text style={[styles.buttonText, { color: fg }]} numberOfLines={1}>{label}</Text>
    </View>
  )
}

function Avatar({ tone = 'tan' }: { tone?: 'tan' | 'lime' }) {
  return <View style={[styles.avatar, { backgroundColor: tone === 'lime' ? colors.lime : colors.tan }]} />
}

function Photo({ size = 34, add = false }: { size?: number; add?: boolean }) {
  return (
    <View style={[styles.photo, { width: size, height: size }, add ? styles.photoAdd : null]}>
      {add ? <Feather name="camera" size={14} color={colors.ink} /> : null}
    </View>
  )
}

function Row({ children, gap = space.sm, between = false }: { children: React.ReactNode; gap?: number; between?: boolean }) {
  return <View style={[styles.row, { gap }, between ? styles.between : null]}>{children}</View>
}

function GridCard({ price }: { price: string }) {
  return (
    <View style={styles.gridCard}>
      <SkeletonBlock height={52} radius={radius.thumbSm} />
      <Line w="80%" h={8} />
      <Text style={styles.price}>{price}</Text>
    </View>
  )
}

/** One side of a handoff: their avatar, a check once they've tapped. */
function Person({ label, tapped, tone }: { label: string; tapped: boolean; tone?: 'tan' | 'lime' }) {
  return (
    <View style={styles.person}>
      <View>
        <Avatar tone={tone} />
        <View style={[styles.tapBadge, tapped ? styles.tapBadgeOn : null]}>
          {tapped ? <Feather name="check" size={10} color={colors.ink} /> : null}
        </View>
      </View>
      <Text style={styles.caption}>{tapped ? `${label} ✓` : `${label}…`}</Text>
    </View>
  )
}

/** Two people meeting up: both tap Zoink It inside the window. */
function Handoff({ uploader, done }: { uploader: 'left' | 'right'; done?: string }) {
  return (
    <>
      <Row between>
        <Person label="Lender" tapped />
        <View style={styles.tapZone}>
          <Pill label="Zoink It" variant="ink" icon="zap" />
          <Text style={styles.timer}>{done ? 'Both tapped' : '4:52 left'}</Text>
        </View>
        <Person label="Renter" tapped={Boolean(done)} tone="lime" />
      </Row>
      <View style={styles.divider} />
      <Row between>
        <Row gap={6}>
          <Photo />
          <Photo />
          <Photo add />
        </Row>
        <View style={styles.photoNote}>
          <Line w="100%" h={8} />
          <Line w="60%" h={8} />
          <Text style={styles.caption}>{uploader === 'left' ? 'Lender adds photos' : 'Renter adds photos'}</Text>
        </View>
      </Row>
      {done ? <Pill label={done} variant="green" icon="unlock" /> : null}
    </>
  )
}

const VISUALS: Record<GuideVisualKind, () => React.ReactNode> = {
  browse: () => (
    <>
      <View style={styles.search}>
        <Feather name="search" size={14} color={colors.mutedAlt} />
        <Line w="55%" h={8} />
      </View>
      <Row gap={6}>
        <Pill label="All" variant="ink" />
        <Pill label="Cameras" variant="surface" />
        <Pill label="Tools" variant="surface" />
      </Row>
      <Row gap={space.md}>
        <GridCard price="$12/day" />
        <GridCard price="$8/day" />
      </Row>
    </>
  ),

  request: () => (
    <>
      <Row between>
        <Line w="40%" h={12} />
        <Row gap={6}>
          <Feather name="chevron-left" size={14} color={colors.mutedAlt} />
          <Feather name="chevron-right" size={14} color={colors.ink} />
        </Row>
      </Row>
      {[0, 1, 2].map((week) => (
        <Row key={week} between>
          {Array.from({ length: 7 }, (_, day) => {
            const n = week * 7 + day
            const picked = n >= 9 && n <= 11
            return <View key={day} style={[styles.day, picked ? styles.dayPicked : null, n === 9 || n === 11 ? styles.dayEdge : null]} />
          })}
        </Row>
      ))}
      <Row between>
        <Line w="35%" h={8} />
        <Text style={styles.price}>3 days</Text>
      </Row>
      <Button label="Send request" />
    </>
  ),

  pay: () => (
    <>
      {['70%', '55%'].map((w) => (
        <Row key={w} between>
          <Line w={w as `${number}%`} h={9} />
          <Line w={44} h={9} />
        </Row>
      ))}
      <Row between>
        <Text style={styles.caption}>Service fee</Text>
        <Line w={36} h={9} />
      </Row>
      <View style={styles.divider} />
      <Row between>
        <Text style={styles.total}>Held now</Text>
        <Pill label="Charged at pickup" variant="lime" icon="lock" />
      </Row>
      <Row between>
        <Text style={styles.caption}>Deposit</Text>
        <Pill label="Separate hold" variant="surface" icon="shield" />
      </Row>
      <Button label="Pay" variant="ink" />
    </>
  ),

  pickup: () => <Handoff uploader="left" />,
  return: () => <Handoff uploader="right" done="Deposit released after 24h" />,
  handoff: () => <Handoff uploader="left" />,

  list: () => (
    <>
      <Row gap={6}>
        <Photo size={48} add />
        <Photo size={48} />
        <Photo size={48} />
        <Photo size={48} />
      </Row>
      <View style={styles.field}>
        <Line w="60%" h={9} />
      </View>
      <Row gap={space.sm}>
        <View style={[styles.field, styles.flex]}>
          <Text style={styles.fieldLabel}>$ / day</Text>
        </View>
        <View style={[styles.field, styles.flex]}>
          <Text style={styles.fieldLabel}>Deposit</Text>
        </View>
      </Row>
      <Row gap={6}>
        <Pill label="On campus" variant="green" icon="map-pin" />
        <Pill label="My area" variant="surface" />
      </Row>
    </>
  ),

  payouts: () => (
    <>
      <Row gap={space.md}>
        <View style={styles.iconBubble}>
          <Feather name="credit-card" size={18} color={colors.ink} />
        </View>
        <View style={styles.flex}>
          <Line w="70%" h={11} />
          <View style={{ height: 6 }} />
          <Line w="90%" h={8} />
        </View>
      </Row>
      <View style={styles.field}>
        <Line w="45%" h={9} />
      </View>
      <View style={styles.field}>
        <Line w="65%" h={9} />
      </View>
      <Button label="Set up payouts" />
      <Row gap={6}>
        <Feather name="check-circle" size={14} color={colors.greenText} />
        <Text style={styles.caption}>Ready to accept bookings</Text>
      </Row>
    </>
  ),

  accept: () => (
    <>
      <View style={styles.requestCard}>
        <Row gap={space.md}>
          <Avatar tone="lime" />
          <View style={styles.flex}>
            <Line w="55%" h={10} />
            <View style={{ height: 6 }} />
            <Line w="80%" h={8} />
          </View>
          <Pill label="New" variant="lime" />
        </Row>
        <Row gap={space.sm}>
          <View style={styles.flex}><Button label="Decline" variant="secondary" /></View>
          <View style={styles.flex}><Button label="Accept" /></View>
        </Row>
      </View>
      <View style={[styles.bubble, styles.bubbleThem]}><Line w={120} h={8} /></View>
      <View style={[styles.bubble, styles.bubbleMe]}><Text style={styles.bubbleText}>Library at 3?</Text></View>
    </>
  ),

  paid: () => (
    <>
      <Text style={styles.caption}>Rental price</Text>
      <View style={styles.bar}>
        <View style={[styles.barPart, { flex: 85, backgroundColor: colors.green }]} />
        <View style={[styles.barPart, { flex: 15, backgroundColor: colors.tan }]} />
      </View>
      <Row between>
        <Row gap={6}>
          <View style={[styles.swatch, { backgroundColor: colors.green }]} />
          <Text style={styles.caption}>You keep</Text>
        </Row>
        <Row gap={6}>
          <View style={[styles.swatch, { backgroundColor: colors.tan }]} />
          <Text style={styles.caption}>Zoink 15%</Text>
        </Row>
      </Row>
      <View style={styles.divider} />
      <Row between>
        <Line w="40%" h={12} />
        <Pill label="Paid out after 24h" variant="lime" icon="clock" />
      </Row>
    </>
  ),
}

const styles = StyleSheet.create({
  frame: {
    width: '100%',
    gap: space.md,
    padding: space.xxl,
    borderRadius: radius.card,
    borderWidth: border.base,
    borderColor: colors.ink,
    backgroundColor: colors.bg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  between: {
    justifyContent: 'space-between',
  },
  flex: {
    flex: 1,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: border.thin,
    borderColor: colors.ink,
  },
  pillBorderless: {
    borderColor: colors.ink,
  },
  pillText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 14,
  },
  button: {
    height: 34,
    borderRadius: radius.pill,
    borderWidth: border.thin,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontFamily: fonts.black,
    fontSize: 13,
    lineHeight: 16,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: border.thin,
    borderColor: colors.ink,
  },
  photo: {
    borderRadius: 8,
    backgroundColor: colors.tan,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoAdd: {
    backgroundColor: colors.surface,
    borderWidth: border.thin,
    borderColor: colors.ink,
    borderStyle: 'dashed',
  },
  photoNote: {
    flex: 1,
    marginLeft: space.md,
    gap: 5,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 34,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: border.thin,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
  },
  gridCard: {
    flex: 1,
    gap: 6,
    padding: 6,
    borderRadius: radius.thumb,
    borderWidth: border.thin,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
  },
  price: {
    ...type.labelSm,
    color: colors.greenText,
  },
  day: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.tan,
  },
  dayPicked: {
    backgroundColor: colors.lime,
    borderWidth: border.thin,
    borderColor: colors.ink,
  },
  dayEdge: {
    backgroundColor: colors.green,
  },
  divider: {
    height: 1.5,
    backgroundColor: colors.divider,
  },
  total: {
    ...type.label,
    color: colors.ink,
  },
  caption: {
    ...type.caption,
    fontFamily: fonts.bold,
    color: colors.mutedAlt,
  },
  person: {
    alignItems: 'center',
    gap: 6,
  },
  tapBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.ink,
  },
  tapBadgeOn: {
    backgroundColor: colors.green,
  },
  tapZone: {
    alignItems: 'center',
    gap: 4,
  },
  timer: {
    fontFamily: fonts.mono,
    fontSize: 11,
    lineHeight: 14,
    color: colors.greenText,
  },
  field: {
    height: 34,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderRadius: radius.thumbSm,
    borderWidth: border.thin,
    borderColor: colors.tan,
    backgroundColor: colors.surface,
  },
  fieldLabel: {
    ...type.caption,
    fontFamily: fonts.bold,
    color: colors.mutedAlt,
  },
  iconBubble: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.green,
    borderWidth: border.thin,
    borderColor: colors.ink,
  },
  requestCard: {
    gap: space.md,
    padding: space.md,
    borderRadius: radius.thumb,
    borderWidth: border.thin,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
  },
  bubble: {
    paddingHorizontal: space.md,
    paddingVertical: 8,
    borderRadius: 14,
  },
  bubbleThem: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.tan,
  },
  bubbleMe: {
    alignSelf: 'flex-end',
    backgroundColor: colors.ink,
  },
  bubbleText: {
    ...type.labelSm,
    color: colors.onInk,
  },
  bar: {
    flexDirection: 'row',
    height: 16,
    borderRadius: radius.pill,
    overflow: 'hidden',
    borderWidth: border.thin,
    borderColor: colors.ink,
  },
  barPart: {
    height: '100%',
  },
  swatch: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: colors.ink,
  },
})
