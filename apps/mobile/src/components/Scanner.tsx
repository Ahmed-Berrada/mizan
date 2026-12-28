import { CameraView } from 'expo-camera';
import { StyleSheet } from 'react-native';

export interface ScannerProps {
  onCode: (code: string) => void;
}

/** The phone's own scanner (iOS and Android apps). The web app uses Scanner.web.tsx. */
export function Scanner({ onCode }: ScannerProps) {
  return (
    <CameraView
      style={StyleSheet.absoluteFill}
      facing="back"
      barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
      onBarcodeScanned={({ data }) => onCode(data)}
    />
  );
}
