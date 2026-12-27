import React from 'react';
import { Text, StyleSheet } from 'react-native';

/**
 * Felis Catus brand logo mark: ᓚᘏᗢ
 */
export default function CatMark({ size = 56, color = '#C96F53' }) {
  return (
    <Text
      accessibilityLabel="Felis Catus logo"
      style={[
        styles.mark,
        {
          color,
          fontSize: Math.round(size * 0.56),
          lineHeight: Math.round(size * 0.72),
        },
      ]}
    >
      ᓚᘏᗢ
    </Text>
  );
}

const styles = StyleSheet.create({
  mark: {
    fontWeight: '600',
    letterSpacing: 1,
    textAlign: 'center',
  },
});
