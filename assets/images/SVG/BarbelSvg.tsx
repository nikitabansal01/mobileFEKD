import type { SvgProps } from 'react-native-svg';
import * as React from "react";
import Svg, { Rect, Defs, Pattern, Use, Image } from "react-native-svg";
const BarbelSvg = (props: SvgProps) => (
  <Svg
    width={39}
    height={24}
    viewBox="0 0 39 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    xmlnsXlink="http://www.w3.org/1999/xlink"
    {...props}
  >
    <Rect y={0.5} width={39} height={23} fill="url(#pattern0_3784_9445)" />
    <Defs>
      <Pattern
        id="pattern0_3784_9445"
        patternContentUnits="objectBoundingBox"
        width={1}
        height={1}
      >
        <Use
          xlinkHref="#image0_3784_9445"
          transform="matrix(0.00589744 0 0 0.01 0.205128 0)"
        />
      </Pattern>
      <Image
        id="image0_3784_9445"
        width={100}
        height={100}
        xlinkHref="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGQAAABkCAYAAABw4pVUAAAACXBIWXMAAAsTAAALEwEAmpwYAAAE90lEQVR4nO2dvW8cRRTARyD/CTR8hgIIggp3gL1vjhSkjwkS8b23FvIfQAEFRVJCBQlVhERDlAIpFAlC0HD35nxULqj5ChJIfCmgJCCCsRQ0m0sw5929/bidmfO8n7TNefd8+347b2d250MpQRAEQRAEQRAEIQho2FshA5+S0b8jwzfE+mxqnr2naP/+5737iPWbyPAFsv4Fjf4KWb9PrJ92+8sD5+TNk3dtbi8v1TkGTfIiGv0PGX3zfxvD1+ujIw9O798f9Y6i0df37X9ng7fWPli7W8XMunnuUWR9CVlfQwM30MAYRwk0ljHZbGmZloKD5BAZfblYSCbzjIoV4t5TyHBlXzBtoBmOl8kgA7ulgW0hpcoFceDAkV4m1r8VBqVAyvpw9fEqMtpIQQMXVExsbOnH8kpGVSlo4NWqQppIQYafVEyQ0R9VDqYfKX+pmGpTyPparWA6loJGf6liYXN7ecnWpuoE0rkU1qdVTKCBcV0hrqRkpZdXHlAxgaMEytoQPqWgSZ5XMZKa5FhTKbbam5rkxPR3koFXakr57gSvPOwnAgGSipTwSEVKeKQiJTxSkRIexHDcd+3LProve58SHRSAFDT6XT9nHyjkWYp9k+jnzAOGPEpBhj/9nHXgkDcp8JmfM14AyLEUZL2DBp7xc7YLQuqsSgy7yPCSn7NcMNLOpeTvI0zoj/QTyln6gl3bcWL6b8JU4JH1KTVFf6hfmLuUQXJ4+jNhAo16a3sDjqzfUA7Sl1BBhkjxCM24P7hKX4IqLhkuSopUcxvKECkOoAbVWLv/xiB5ct7pyx6vYoYayijL+62ksN6xY01UjFAHMuYkZaRigzqU0VaKPcZ2dVWxQA5ktJFiey2qWCCHMlpIOadigDzIqCsFjf5+Y+vIveqgQzXbGV002LLGo61FFf/PH+3ILHXQIY8lI7ek5EixJYOGq4+ogw4FJOPObxr2VtCAycQwXLXj0yVNGTdpSgjonhEstjgiw3t2cIrt/EUMH3fZo4ICTFPBYG9U2Q1rf+Nnp4sHaSQyymUQww+uUgRJmirm5UFyf7mM/1LFPEoKSckoBxnO18nfbaSQyKgQJAN/1L2pNpFCImM29tFxnYlZmkohkVHnytVbdYXUkSIyatJnvdrVu2WR0ZC2fWDzpNiOBdLoa0EX/ZVoBK/J45CFlAJxPJtaDCkgMsKRAiIjnJICIqOMvEEoXdS+kPWpaB6hN+X2vLZ2uJaLYWH9nOFnQtEIJAOvTwdHuvD7HoEkUtyT9ago6XvkKn0JE5D1cHYQRYoz7GzM1a5skeIENPrX6ulGpHSOnXSr3j1ApHSKnZbOTk8nUgLCTpHdQMrc2ympzJQgUoJGSkqAiJQAESmeydbpGySH9n5ml2TIFlz0XCXG2FY+2xjrhya9Fi+HKQXGKibQwDt7AhCcFDRwo+5KngtNTrA7lUJ1u6wyXI1qloSChbY6k4Izlj7d9x0MF1VMEMPPBcHwnr7QLiIZw9DjvRDDhyVBmYMU2M0bXE8zp+aDK3bNWxUbtlo5I6gtpJTPa0sFUqKVcRs0+u15S8naEBUmGcZsKTwYZ/eybFA+XIwuTeUO2GF9uiS4123jcfo4KyXvKfGtienrzfi8ub28FFVtqgqTq/WCXfWYGP7Ogs1wpmwFy1vvU/RZMvpbu6w2Gv2JrBIgCIIgCIIgCIKgguFfCRmlW/mLciUAAAAASUVORK5CYII="
      />
    </Defs>
  </Svg>
);
export default BarbelSvg;
