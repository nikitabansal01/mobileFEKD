import React, { useState } from 'react';
import { Dimensions, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import type { SeverityRecord } from '../services/personalInsightsService';
import { parseCalendarDate } from '../utils/calendarDate';
import { severityGeometry } from '../utils/insightRecords';

/** AUVRA check-in history: real calendar spacing and a visible first observation. */
export default function SeverityHistoryChart({ records, month }: { records: SeverityRecord[]; month: string }) {
  const [width, setWidth] = useState(Math.max(220, Dimensions.get('window').width - 92));
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const height = 176;
  const points = severityGeometry(records, month, width, height);
  const selected = points.find(point => point.key === selectedKey) || points[points.length - 1];
  const first = parseCalendarDate(`${month}-01`)!;
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const plotWidth = width - 52;
  const path = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ');
  const area = points.length > 1 ? `${path} L ${points[points.length - 1].x} 146 L ${points[0].x} 146 Z` : '';
  const label = (record: SeverityRecord) => parseCalendarDate(record.date)!.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  return <View style={styles.container} onLayout={event => {
    const next = event.nativeEvent.layout.width;
    if (next >= 100 && Math.abs(next - width) > 1) setWidth(next);
  }}>
    <View style={{ height }}>
      <Svg width={width} height={height} accessible={false}>
        <Defs><LinearGradient id="auvraSeverityFill" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#C17EC9" stopOpacity={0.18} />
          <Stop offset="1" stopColor="#C17EC9" stopOpacity={0.02} />
        </LinearGradient></Defs>
        {[1, 3, 5, 7, 9].map(value => {
          const y = 12 + (9 - value) / 8 * 134;
          return <React.Fragment key={value}>
            <Line x1={30} x2={width - 22} y1={y} y2={y} stroke="#E8E5EB" strokeDasharray="4 5" />
            <SvgText x={16} y={y + 4} fill="#949494" fontSize={10} fontFamily="Inter400" textAnchor="end">{value}</SvgText>
          </React.Fragment>;
        })}
        {[1, 8, 15, 22, days].map(day => <SvgText key={day} x={30 + (day - 1) / (days - 1) * plotWidth}
          y={170} fill="#949494" fontSize={10} fontFamily="Inter400" textAnchor="middle">{day}</SvgText>)}
        {!!area && <Path d={area} fill="url(#auvraSeverityFill)" />}
        {points.length > 1 && <Path d={path} stroke="#C17EC9" strokeWidth={2} fill="none" />}
        {points.map(point => <React.Fragment key={point.key}>
          {point.key === selected?.key && <Circle cx={point.x} cy={point.y} r={10} fill="#C17EC9" opacity={0.15} />}
          <Circle cx={point.x} cy={point.y} r={4.5} fill="#C17EC9" stroke="#FFFFFF" strokeWidth={1.5} />
        </React.Fragment>)}
      </Svg>
      {points.map(point => <TouchableOpacity key={point.key} accessibilityRole="button"
        accessibilityLabel={`${label(point.record)}, severity ${point.record.severity} out of 9${point.record.phase ? `, ${point.record.phase}` : ''}`}
        accessibilityState={{ selected: point.key === selected?.key }} onPress={() => setSelectedKey(point.key)}
        style={[styles.pointTarget, { left: Math.max(0, Math.min(width - 44, point.x - 22)), top: Math.max(0, point.y - 22) }]} />)}
    </View>
    {selected && <Text style={styles.detail} accessibilityLiveRegion="polite">
      {label(selected.record)} · {selected.record.severity}/9{selected.record.phase ? ` · ${selected.record.phase}` : ''}
    </Text>}
    <Text style={styles.caption}>Tap a point to view its check-in. Unrecorded days stay empty.</Text>
  </View>;
}

const styles = StyleSheet.create({
  container: { width: '100%' },
  pointTarget: { position: 'absolute', width: 44, height: 44 },
  detail: { color: '#6F6F6F', fontFamily: 'Inter500', fontSize: 12, textAlign: 'center', marginTop: 12, lineHeight: 18 },
  caption: { color: '#949494', fontFamily: 'Inter400', fontSize: 10, textAlign: 'center', marginTop: 6, lineHeight: 15 },
});
