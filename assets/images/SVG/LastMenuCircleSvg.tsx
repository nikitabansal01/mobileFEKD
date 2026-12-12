import type { SvgProps } from 'react-native-svg';
import * as React from "react";
import Svg, { Circle, Path } from "react-native-svg";
const LastMenuCircleSvg = (props: SvgProps) => (
  <Svg
    xmlns="http://www.w3.org/2000/svg"
    width={18}
    height={18}
    viewBox="0 0 19 19"
    fill="none"
    {...props}
  >
    <Circle
      cx={9.49684}
      cy={9.48996}
      r={7.44507}
      transform="rotate(0.0975392 9.49684 9.48996)"
      fill="#EFC2D3"
    />
    <Path
      d="M18.0028 9.50636C17.9948 14.2056 14.1789 18.0085 9.47967 18.0005C4.78048 17.9925 0.977515 14.1766 0.985515 9.47739C0.993515 4.7782 4.80945 0.975235 9.50864 0.983235C14.2078 0.991235 18.0108 4.80717 18.0028 9.50636ZM1.83638 9.47884C1.82918 13.7081 5.25185 17.1425 9.48112 17.1497C13.7104 17.1569 17.1447 13.7342 17.1519 9.50491C17.1591 5.27564 13.7365 1.8413 9.50719 1.8341C5.27792 1.8269 1.84358 5.24957 1.83638 9.47884Z"
      fill="#F293B7"
    />
    <Circle
      cx={9.49757}
      cy={9.49244}
      r={6.38149}
      transform="rotate(0.0975392 9.49757 9.49244)"
      fill="#FFD7E6"
    />
    <Circle
      cx={9.49757}
      cy={9.49244}
      r={6.38149}
      transform="rotate(0.0975392 9.49757 9.49244)"
      fill="#FFD7E6"
    />
    <Circle
      cx={9.49317}
      cy={9.49301}
      r={4.25433}
      transform="rotate(0.0975392 9.49317 9.49301)"
      fill="#FFE5EF"
    />
  </Svg>
);
export default LastMenuCircleSvg;
