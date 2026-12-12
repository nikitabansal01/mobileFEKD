import 'react-native';
import type { ViewProps } from 'react-native';

// ImageViewNativeComponent includes native ViewProps. Preserve the existing
// decorative-image hit testing without changing the artwork or its layout.
declare module 'react-native' {
  interface ImageProps {
    pointerEvents?: ViewProps['pointerEvents'];
  }
}
