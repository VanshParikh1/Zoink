import React from 'react'
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native'
import { UNIVERSITY_LABELS, UNIVERSITY_SHORT_LABELS, type University } from '@zoink/shared'
import { radius } from '../../theme/tokens'
import { fonts } from '../../theme/typography'

// Each school's own colours: its main colour as the fill, the text in white
// or its accent colour. Keys follow the University enum.
const SCHOOL_COLORS: Record<University, { bg: string; fg: string }> = {
  UOFT: { bg: '#1E3765', fg: '#FFFFFF' }, // navy
  TMU: { bg: '#FFDC00', fg: '#004C9B' }, // yellow, blue text
  LAURIER: { bg: '#330072', fg: '#F2A900' }, // purple, gold text
  YORK: { bg: '#E31837', fg: '#FFFFFF' }, // red
  ONTARIO_TECH: { bg: '#003C71', fg: '#E75D2A' }, // blue, orange text
  MCMASTER: { bg: '#7A003C', fg: '#FDBF57' }, // maroon, gold text
  WATERLOO: { bg: '#000000', fg: '#FED34C' }, // black, gold text
  GUELPH: { bg: '#C20430', fg: '#FFC72A' }, // red, gold text
}

type Props = {
  school: University
  /** 13 on the profile; 12 (the badge size) on cards. */
  size?: 12 | 13
  style?: StyleProp<ViewStyle>
}

/** A small pill with the school's short name ("UofT") in its colours. */
export default function SchoolTag({ school, size = 12, style }: Props) {
  const colors = SCHOOL_COLORS[school]
  const label = UNIVERSITY_SHORT_LABELS[school]
  if (!colors || !label) return null
  return (
    <View
      style={[styles.tag, { backgroundColor: colors.bg }, style]}
      accessible
      accessibilityLabel={UNIVERSITY_LABELS[school]}
    >
      <Text style={[styles.text, { color: colors.fg, fontSize: size, lineHeight: size + 4 }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  // Same outer size as a borderless Badge.
  tag: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: 11,
    paddingVertical: 4,
  },
  text: {
    fontFamily: fonts.bold,
    flexShrink: 1,
  },
})
