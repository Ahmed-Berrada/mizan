import { StyleSheet, Text, View } from 'react-native';

export default function Home() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Mizan</Text>
      <Text style={styles.subtitle}>Scan · Eat · Train</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  title: { fontSize: 40, fontWeight: '700' },
  subtitle: { fontSize: 16, opacity: 0.6 },
});
