import 'react-native-svg/lib/typescript/elements/Svg';

// Retain the XML namespace attributes in the team's exported SVG artwork.
// They are SVG metadata, with no effect on native drawing or layout.
declare module 'react-native-svg/lib/typescript/elements/Svg' {
  interface SvgProps {
    xmlns?: string;
    xmlnsXlink?: string;
  }
}
