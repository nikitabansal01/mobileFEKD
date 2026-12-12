/** Dimensionless Figma illustration; never use these paths as patient measurements. */
export const ILLUSTRATIVE_CYCLE_DAYS = 28;
export const EDUCATIONAL_CYCLE_DATA = {
  progesterone: [0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.4,0.6,1,1.6,2.4,3.4,4.5,5.5,6.3,6.9,7.3,7.5,7.6,7.6,7.5,7.3,7,6.6,6.1,5.5,4.9,4.3,3.7,3.1,2.6,2.1,1.7,1.3,1,0.7].map(value => ({ value })),
  estrogen: [1.3,1.3,1.3,1.3,1.3,1.3,1.33,1.351,1.4,1.45,1.5,1.55,1.6,1.65,1.7,1.75,1.82,1.95,2.1,2.3,2.5,2.8,3.3,4.1,5.5,8.3,8.3,5.5,2.65,1.9,2.5,3.25,3.9,4.5,4.95,5.28,5.55,5.68,5.75,5.7,5.53,5.28,4.96,4.58,4.25,3.85,3.5,3.15,2.85,2.55,2.25,1.98,1.8,1.7,1.8,2].map(value => ({ value })),
  testosterone: [0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.85,1.105,1.805,2.41,2.35,1.66,1.09,0.85,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8].map(value => ({ value })),
  lh: [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1.03,1.1,1.5,2.98,7.65,7.5,2.47,1.2,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1].map(value => ({ value })),
};

export function illustrativeHormoneValue(day: number, type: keyof typeof EDUCATIONAL_CYCLE_DATA): number | null {
  if (!Number.isInteger(day) || day < 1 || day > ILLUSTRATIVE_CYCLE_DAYS) return null;
  const index = (day - 1) * 2;
  return (EDUCATIONAL_CYCLE_DATA[type][index].value + EDUCATIONAL_CYCLE_DATA[type][index + 1].value) / 2;
}
