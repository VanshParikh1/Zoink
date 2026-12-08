import React, { useState } from 'react'
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { colors } from '../../theme/colors'
import { radius } from '../../theme/tokens'
import { fonts, type } from '../../theme/typography'

/** One line of a price table. `info`, when set, puts an info icon after the
 *  label that shows the text under the row when tapped. */
export type PriceRow = { label: string; value: string; info?: string }

type Props = {
  rows: PriceRow[]
  total?: PriceRow
  highlight?: 'lime' | 'green' | 'none'
  style?: StyleProp<ViewStyle>
}

const DIVIDER = 1.5

export default function PriceTable({ rows, total, highlight = 'none', style }: Props) {
  const totalBg = highlight === 'lime' ? colors.lime : highlight === 'green' ? colors.green : undefined
  const [openInfo, setOpenInfo] = useState<number | null>(null)
  return (
    <View style={style}>
      {rows.map((row, i) => (
        <View key={`${row.label}-${i}`} style={i > 0 ? styles.divided : null}>
          <View style={styles.row}>
            <View style={styles.labelWrap}>
              <Text style={styles.label}>{row.label}</Text>
              {row.info ? (
                <Pressable
                  onPress={() => setOpenInfo(openInfo === i ? null : i)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={`What the ${row.label.toLowerCase()} covers`}
                  accessibilityState={{ expanded: openInfo === i }}
                >
                  <Feather name="info" size={14} color={colors.muted} />
                </Pressable>
              ) : null}
            </View>
            <Text style={styles.value}>{row.value}</Text>
          </View>
          {row.info && openInfo === i ? <Text style={styles.info}>{row.info}</Text> : null}
        </View>
      ))}
      {total ? (
        <View
          style={[
            styles.row,
            styles.totalRow,
            rows.length > 0 && !totalBg ? styles.divided : null,
            totalBg ? { backgroundColor: totalBg, marginTop: 8 } : null,
          ]}
        >
          <Text style={styles.total}>{total.label}</Text>
          <Text style={styles.total}>{total.value}</Text>
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  divided: {
    borderTopWidth: DIVIDER,
    borderTopColor: colors.divider,
  },
  totalRow: {
    paddingHorizontal: 12,
    marginHorizontal: -12,
    borderRadius: radius.thumbSm,
  },
  labelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  label: {
    ...type.bodySm,
    color: colors.muted,
    flexShrink: 1,
  },
  info: {
    ...type.caption,
    color: colors.muted,
    paddingBottom: 10,
  },
  value: {
    ...type.label,
    color: colors.ink,
  },
  total: {
    fontFamily: fonts.black,
    fontSize: 17,
    lineHeight: 21,
    color: colors.ink,
  },
})
