export function rewardProgressGradient(progress: number) {
  const fullColors = ['#A29AEA', '#C17EC9', '#D482B9', '#E98BAC', '#FDC6D1'];
  const fullLocations = [0, 0.3, 0.6, 0.8, 1];
  const percent = Number.isFinite(progress) ? Math.min(Math.max(progress, 0), 100) : 0;
  const fraction = percent / 100;
  const colors: string[] = [], locations: number[] = [];
  for (let i = 0; i < fullColors.length; i++) {
    if (fullLocations[i] <= fraction) {
      colors.push(fullColors[i]);
      locations.push(fraction === 0 ? 0 : fullLocations[i] / fraction);
    }
  }
  if (colors.length < 2) { colors.push(fullColors[1]); locations.push(1); }
  return { percent, colors: colors as [string, string, ...string[]],
    locations: locations.map(value => Math.min(Math.max(value, 0), 1)) as [number, number, ...number[]] };
}
