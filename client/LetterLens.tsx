/**
 * L3 — GEB
 * Input: その場所で公開中の置き手紙、地点名、閉じる操作。
 * Output: ネイティブ版では AR 表示が未対応であることの案内。
 * Pos: [L2](L2.md) 置き手紙の AR 表示（検討中の試作）。Web 版は LetterLens.web.tsx。
 * Effects/Dependencies: なし。カメラや端末の向きは使わない。
 */
import { Modal, StyleSheet, Text, View } from 'react-native';
import { Action, Card, ui } from './ui';
import type { LetterLensProps } from './LetterLens.types';

export default function LetterLens({ onClose }: LetterLensProps) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.dialog}>
          <Card>
            <Text accessibilityRole="header" style={ui.subtitle}>置き手紙は Web 版の AR で開けます</Text>
            <Text style={ui.body}>アプリ版の AR は準備中です。今はブラウザーで開いた ENISHI から、置き手紙を読んだり結んだりできます。</Text>
            <Action label="閉じる" tone="secondary" onPress={onClose} />
          </Card>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#00000066', alignItems: 'center', justifyContent: 'center', padding: 20 },
  dialog: { width: '100%', maxWidth: 420 },
});
