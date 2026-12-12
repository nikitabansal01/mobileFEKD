import Images from '@/assets/images';
import { EDUCATIONAL_CYCLE_DATA, ILLUSTRATIVE_CYCLE_DAYS, illustrativeHormoneValue } from '@/utils/illustrativeCycle';
import { loadInsightsData, InsightsData } from '@/services/personalInsightsService';
import SeverityHistoryChart from '@/components/SeverityHistoryChart';
import { severityRecords, severitySummary, questRecords, concernKey, concernOptions,
  checkinRecords, recordedFactors, availableInsightMonths } from '@/utils/insightRecords';
import { parseCalendarDate } from '@/utils/calendarDate';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState } from 'react';
import { getAuth } from 'firebase/auth';
import {
  Dimensions,
  FlatList,
  Image,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import { BarChart, LineChart } from 'react-native-gifted-charts';
import { responsiveHeight, responsiveWidth } from 'react-native-responsive-dimensions';
import { SafeAreaView } from 'react-native-safe-area-context';
import { moderateScale, scale, verticalScale } from 'react-native-size-matters';
import Svg, { Line } from 'react-native-svg';
import { FONT_FAMILIES as FONTS } from '../../constants/fonts';

const { width: screenWidth } = Dimensions.get('window');
type InsightStackParams = {
  MainScreenTabs: undefined;
  ChatbotScreen: { conversationContext: { context: 'know_body'; initialMessage: string; userResponse: string } };
};

const InsightScreen = () => {
  const navigation = useNavigation<StackNavigationProp<InsightStackParams, 'MainScreenTabs'>>();
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [data, setData] = useState<InsightsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedConcern, setSelectedConcern] = useState('');
  const [showMonthModal, setShowMonthModal] = useState(false);
  const [showConcernModal, setShowConcernModal] = useState(false);
  const cycleChartScrollRef = useRef<ScrollView>(null);
  const pageScrollRef = useRef<ScrollView>(null);
  const loadedUidRef = useRef<string | null>(null);
  const monthChosenRef = useRef(false);

  useFocusEffect(React.useCallback(() => {
    const controller = new AbortController();
    let active = true;
    const uid = getAuth().currentUser?.uid || null;
    if (loadedUidRef.current !== uid) {
      loadedUidRef.current = uid;
      setData(null);
      setSelectedConcern('');
      monthChosenRef.current = false;
    }
    const timeout = setTimeout(() => controller.abort(), 30000);
    setLoading(true);
    setLoadError(null);
    loadInsightsData(controller.signal).then(result => {
      if (!active) return;
      setData(result);
      const options = concernOptions(result.profile, result.trends);
      setSelectedConcern(previous => options.find(option => concernKey(option) === concernKey(previous)) || options[0] || previous);
      if (!monthChosenRef.current) setSelectedMonth(result.asOfDate.slice(0, 7));
    }).catch(() => {
      if (active) setLoadError('Could not load insights. Please try again.');
    }).finally(() => {
      clearTimeout(timeout);
      if (active) setLoading(false);
    });
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [reloadKey]));

  const now = new Date();
  const asOfDate = data?.asOfDate || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const concerns = concernOptions(data?.profile || null, data?.trends || null);
  const scopedCheckins = checkinRecords(data?.trends || null, selectedConcern, selectedMonth, asOfDate);
  const ratings = severityRecords(data?.trends || null, selectedConcern, selectedMonth, asOfDate);
  const factorHistory = recordedFactors(scopedCheckins);
  const quests = questRecords(data?.assignments?.hormone_stats);
  const months = availableInsightMonths(data?.trends || null, asOfDate);
  const monthLabel = (month: string) => {
    const [year, number] = month.split('-').map(Number);
    return new Date(year, number - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  };
  const selectConcern = (direction: number) => {
    if (!concerns.length) return;
    const index = concerns.findIndex(value => concernKey(value) === concernKey(selectedConcern));
    setSelectedConcern(concerns[(Math.max(index, 0) + direction + concerns.length) % concerns.length]);
  };

  // Preserve the existing educational 28-day illustration. The phase caption
  // comes from the same survey-based API as Home, never from these sample curves.
  const CYCLE_LENGTH = ILLUSTRATIVE_CYCLE_DAYS;
  const actualCycleDay = data?.cycle?.cycle_info?.cycle_day;
  const knownPhase = /menses|menstrual|follicular|ovulation|luteal/i.test(data?.cycle?.cycle_info.phase || '');
  const showCycleMarker = knownPhase && Number.isInteger(actualCycleDay) && actualCycleDay! >= 1 && actualCycleDay! <= CYCLE_LENGTH &&
    (!data?.cycle?.cycle_info.cycle_length_days || data.cycle.cycle_info.cycle_length_days === ILLUSTRATIVE_CYCLE_DAYS);
  const currentCycleDay = showCycleMarker ? actualCycleDay! : 1;

  // Calculate vertical line position based on current cycle day
  const todayVerticalLineLeft = 14 + ((currentCycleDay - 1) * 2 * 20) + 10;

  // Get hormone value for a specific day in cycle (1-28, maps to data index since 2 points per day)
  const getHormoneValue = (day: number, type: keyof typeof EDUCATIONAL_CYCLE_DATA) => (illustrativeHormoneValue(day, type) ?? 0) + 2;
  // LineChart coordinate system parameters
  const CHART_HEIGHT = 200;
  const MAX_VALUE = 10;
  const SPACING = 20;
  const INITIAL_SPACING = 0;

  // Calculate the exact x position the LineChart uses for current cycle day
  const dataPointIndex = (currentCycleDay - 1) * 2; // Day 1 = index 0, Day 15 = index 28
  const chartXPosition = INITIAL_SPACING + (dataPointIndex * SPACING);

  // Character positioning should match chart's X exactly
  const hormoneCharacterLeft = chartXPosition + 14 - 11; // 14 is your padding, 21 is half character width

  // Helper function to match LineChart's Y position calculation
  // const getChartYPosition = (value: number) => {
  //   const normalizedValue = value / MAX_VALUE; // 0 to 1
  //   const yPosition = CHART_HEIGHT - (normalizedValue * CHART_HEIGHT); // Flip because chart grows upward
  //   return yPosition - 21; // Subtract half character height to center vertically
  // };
  // Simpler Y position calculation - matching chart exactly
  const getChartYPosition = (value: number) => {
    if (!value || value === 0) {
      console.warn('Invalid hormone value:', value);
      return 0;
    }
    // Direct calculation matching LineChart's internal logic
    const yPixels = (value / MAX_VALUE) * CHART_HEIGHT;
    const flippedY = CHART_HEIGHT - yPixels; // Chart draws from bottom up
    return flippedY + 40 - 11; // 40 is top offset for bar labels, 21 is half character height
  };

  const progesteroneTop = getChartYPosition(getHormoneValue(currentCycleDay, 'progesterone'));
  const estrogenTop = getChartYPosition(getHormoneValue(currentCycleDay, 'estrogen'));
  const testosteroneTop = getChartYPosition(getHormoneValue(currentCycleDay, 'testosterone'));

  // Calculate date label position based on current cycle day
  const todayDateLabelLeft = 14 + ((currentCycleDay - 1) * 2 * 20) + 5;

  // Current date label like "Wed\nSep 10"
  const todayLabel = (() => {
    const now = parseCalendarDate(asOfDate) || new Date();
    const weekday = now.toLocaleDateString('en-US', { weekday: 'short' });
    const month = now.toLocaleDateString('en-US', { month: 'short' });
    const day = now.getDate();
    return `${weekday}\n${month} ${day}`;
  })();

  // Disable back gesture when using AppIntroSlider
  useFocusEffect(
    React.useCallback(() => {
      navigation.setOptions({
        gestureEnabled: false,
      });

      return () => {
        navigation.setOptions({
          gestureEnabled: true,
        });
      };
    }, [navigation])
  );


  // Auto-scroll to current cycle day when page loads
  useEffect(() => {
    if (cycleChartScrollRef.current) {
      const timer = setTimeout(() => {
        // Calculate position: (currentCycleDay - 1) * 2 * 20px spacing (2 points per day, 20px spacing) - offset for centering
        const scrollPosition = ((currentCycleDay - 1) * 2 * 20) - 100;
        cycleChartScrollRef.current?.scrollTo({
          x: Math.max(0, scrollPosition),
          animated: true
        });
      }, 1000); // Delay to ensure chart is rendered
      return () => clearTimeout(timer);
    }
  }, [currentCycleDay]);

  const getCharacterImage = (title: string) => {
    switch (title) {
      case 'Androgens': return Images.AndrogensBothHand;
      case 'Insulin': return Images.InsulinBothHand;
      case 'Thyroid': return Images.ThyroidBothHand;
      case 'Progesterone':
        return require('../../assets/images/hormoneBuddy/ProgesteroneBothHand.png');
      case 'Estrogen':
        return Images.EstrogenBothHand;
      case 'LH':
        return Images.LHCharacterBothHand;
      case 'FSH':
        return Images.GraphicFSHDefault;
      case 'Testosterone':
        return require('../../assets/images/hormoneBuddy/TestosteroneBothHand.png');
      case 'Cortisol':
        return require('../../assets/images/hormoneBuddy/CortisolBothHand.png');
      default:
        return require('../../assets/images/auvra-avatar-1.png');
    }
  };

  const getGradientColors = (color: string): [string, string] => {
    // Handle RGB format
    const rgbMatch = color.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
    if (rgbMatch) {
      const r = parseInt(rgbMatch[1]);
      const g = parseInt(rgbMatch[2]);
      const b = parseInt(rgbMatch[3]);
      return [
        `rgba(${r}, ${g}, ${b}, 0.25)`,
        `rgba(${r}, ${g}, ${b}, 0)`
      ];
    }

    // Convert hex color to RGB for gradient
    const hexToRgb = (hex: string) => {
      const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
      return result ? {
        r: parseInt(result[1], 16),
        g: parseInt(result[2], 16),
        b: parseInt(result[3], 16)
      } : null;
    };

    const rgb = hexToRgb(color);
    if (!rgb) return ['rgba(162, 154, 234, 0.25)', 'rgba(162, 154, 234, 0)'];

    return [
      `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.25)`,
      `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0)`
    ];
  };


  const renderPrevButton = () => (
    <TouchableOpacity style={styles.navButton} onPress={() => selectConcern(-1)} disabled={concerns.length < 2}
      accessibilityRole="button" accessibilityLabel="Previous concern" accessibilityState={{ disabled: concerns.length < 2 }}>
      <Ionicons name="chevron-back" size={24} color="#6F6F6F" />
    </TouchableOpacity>
  );

  const renderNextButton = () => (
    <TouchableOpacity style={styles.navButton} onPress={() => selectConcern(1)} disabled={concerns.length < 2}
      accessibilityRole="button" accessibilityLabel="Next concern" accessibilityState={{ disabled: concerns.length < 2 }}>
      <Ionicons name="chevron-forward" size={24} color="#6F6F6F" />
    </TouchableOpacity>
  );

  const renderMonthSelector = () => (
    <View style={styles.monthSelector}>
      <Text style={styles.monthText}>{monthLabel(selectedMonth)}</Text>
      <TouchableOpacity style={styles.monthDropdown} onPress={() => setShowMonthModal(true)} accessibilityRole="button" accessibilityLabel="Choose insights month">
        <Text style={styles.monthDropdownText}>Month</Text>
        <Ionicons name="chevron-down" size={12} color="#404040" />
      </TouchableOpacity>
    </View>
  );

  const renderProgressChart = () => (
    <View style={styles.progressCard}>
      <Text style={styles.progressText}>
        {loading && !data ? 'Loading your check-in history…' : data?.trends === null || !data
          ? 'Check-in history could not be loaded.' : scopedCheckins.length > 0 && ratings.length === 0
            ? `${scopedCheckins.length} check-in${scopedCheckins.length === 1 ? '' : 's'} recorded. No severity rating was saved.`
            : severitySummary(ratings)}
      </Text>
      {ratings.length > 0 && (
        <View style={styles.chartContainer}>
          <SeverityHistoryChart records={ratings} month={selectedMonth} />
          <Text style={styles.disclaimerText}>Self-reported severity · 1–9 scale</Text>
        </View>
      )}
    </View>
  );



  const renderActionItem = (emoji: string, label: string) => (
    <View style={styles.actionItem}>
      <View style={styles.actionIcon}>
        <Text style={styles.actionEmoji}>{emoji}</Text>
      </View>
      <Text style={styles.actionLabel}>{label}</Text>
    </View>
  );

  const renderDivider = (text: string) => (
    <View style={styles.dividerContainer}>
      <View style={styles.dividerLineContainer}>
        <Svg width="100%" height="1">
          <Line
            x1="0"
            y1="0"
            x2="100%"
            y2="0"
            stroke="#CFCFCF"
            strokeWidth="1"
            strokeDasharray="4,2"
          />
        </Svg>
      </View>
      <Text style={styles.dividerText}>{text}</Text>
      <View style={styles.dividerLineContainer}>
        <Svg width="100%" height="1">
          <Line
            x1="0"
            y1="0"
            x2="100%"
            y2="0"
            stroke="#CFCFCF"
            strokeWidth="1"
            strokeDasharray="4,2"
          />
        </Svg>
      </View>
    </View>
  );

  const renderCycleDivider = (text: string) => (
    <View style={styles.dividerContainer}>
      <View style={styles.dividerLineContainer}>
        <View style={styles.dividerLine} />
      </View>
      <Text style={styles.cycleDividerText}>{text}</Text>
      <View style={styles.dividerLineContainer}>
        <View style={styles.dividerLine} />
      </View>
    </View>
  );

  const cycleCard = React.useMemo(() => (<View style={styles.cycleCard}>
          <Text style={styles.cycleText}>
            {data?.cycle?.cycle_info?.phase && actualCycleDay
              ? `${data.cycle.cycle_info.phase} (Day ${actualCycleDay})`
              : loading && !data ? 'Loading your cycle estimate…' : 'Cycle phase estimate is not available.'}
          </Text>

          <Text style={styles.disclaimerText}>Illustrative 28-day hormone pattern · not a lab measurement. Your phase estimate uses your saved period information.</Text>


          <ScrollView
            ref={cycleChartScrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.cyclePhaseChartScrollView}
          >
            <View style={styles.cyclePhaseChartScrollContent}>
              <View style={styles.chartWithOverlay}>

                <BarChart
                  data={[
                    {
                      value: 100,
                      frontColor: '#F7F7FF',
                      spacing: 4,
                      barWidth: 5 * 40,
                      topLabelComponent: () => (
                        <Text style={styles.barLabelText}>Menstrual</Text>
                      )
                    },
                    {
                      value: 100,
                      frontColor: '#F7F7FF',
                      spacing: 4,
                      barWidth: 7 * 40,
                      topLabelComponent: () => (
                        <Text style={styles.barLabelText}>Follicular</Text>
                      )
                    },
                    {
                      value: 100,
                      frontColor: '#F7F7FF',
                      spacing: 4,
                      barWidth: 2 * 40,
                      topLabelComponent: () => (
                        <Text style={styles.barLabelText}>Ovulation</Text>
                      )
                    },
                    {
                      value: 100,
                      frontColor: '#F7F7FF',
                      spacing: 4,
                      barWidth: 14 * 40,
                      topLabelComponent: () => (
                        <Text style={styles.barLabelText}>Luteal</Text>
                      )
                    },
                  ]}
                  height={200}
                  noOfSections={1}
                  yAxisThickness={0}
                  xAxisThickness={0}
                  hideRules
                  hideYAxisText={true}
                  barBorderRadius={8}
                  hideAxesAndRules={true}
                  isAnimated
                  animationDuration={800}
                  spacing={0}
                />


                <View style={[
                  styles.todayVerticalLine,
                  { left: todayVerticalLineLeft, display: showCycleMarker ? "flex" : "none" }
                ]}>
                  <View style={styles.todayLine} />
                </View>


                <View style={[styles.chartHormoneCharacters, { display: showCycleMarker ? "flex" : "none" }]}>

                  <View style={[styles.chartHormoneCharacter, {
                    left: hormoneCharacterLeft,
                    top: progesteroneTop
                  }]}>
                    <Image
                      source={require('../../assets/images/hormoneBuddy/ProgesteroneBothHand.png')}
                      style={styles.chartCharacterImage}
                      resizeMode="contain"
                    />
                  </View>

                  <View style={[styles.chartHormoneCharacter, {
                    left: hormoneCharacterLeft,
                    top: estrogenTop
                  }]}>
                    <Image
                      source={require('../../assets/images/hormoneBuddy/EstrogenBothHand.png')}
                      style={styles.chartCharacterImage}
                      resizeMode="contain"
                    />
                  </View>


                  <View style={[styles.chartHormoneCharacter, {
                    left: hormoneCharacterLeft,
                    top: testosteroneTop
                  }]}>
                    <Image
                      source={require('../../assets/images/hormoneBuddy/TestosteroneBothHand.png')}
                      style={styles.chartCharacterImage}
                      resizeMode="contain"
                    />
                  </View>





                </View>


                <View style={styles.lineChartOverlay}>

                  <LineChart
                    data={EDUCATIONAL_CYCLE_DATA.progesterone}
                    data2={EDUCATIONAL_CYCLE_DATA.estrogen}
                    data3={EDUCATIONAL_CYCLE_DATA.testosterone}
                    data4={EDUCATIONAL_CYCLE_DATA.lh}

                    // data4={[
                    //   // LH (Black) - Smooth transitions with sharp but natural peak at ovulation
                    //   // Day 1
                    //   { value: 1 }, { value: 1 },
                    //   // Day 2
                    //   { value: 1 }, { value: 1 },
                    //   // Day 3
                    //   { value: 1 }, { value: 1 },
                    //   // Day 4
                    //   { value: 1 }, { value: 1 },
                    //   // Day 5
                    //   { value: 1 }, { value: 1 },
                    //   // Day 6
                    //   { value: 1 }, { value: 1 },
                    //   // Day 7
                    //   { value: 1 }, { value: 1 },
                    //   // Day 8
                    //   { value: 1 }, { value: 1 },
                    //   // Day 9
                    //   { value: 1 }, { value: 1 },
                    //   // Day 10
                    //   { value: 1 }, { value: 1 },
                    //   // Day 11
                    //   { value: 1 }, { value: 1 },
                    //   // Day 12
                    //   { value: 1 }, { value: 1.1 },
                    //   // Day 13
                    //   { value: 1.3 }, { value: 1.8 },
                    //   // Day 14
                    //   { value: 3.5 }, { value: 6.5 },
                    //   // Day 15
                    //   { value: 7.5 }, { value: 4.5 },
                    //   // Day 16
                    //   { value: 2.2 }, { value: 1.4 },
                    //   // Day 17
                    //   { value: 1.15 }, { value: 1.05 },
                    //   // Day 18
                    //   { value: 1 }, { value: 1 },
                    //   // Day 19
                    //   { value: 1 }, { value: 1 },
                    //   // Day 20
                    //   { value: 1 }, { value: 1 },
                    //   // Day 21
                    //   { value: 1 }, { value: 1 },
                    //   // Day 22
                    //   { value: 1 }, { value: 1 },
                    //   // Day 23
                    //   { value: 1 }, { value: 1 },
                    //   // Day 24
                    //   { value: 1 }, { value: 1 },
                    //   // Day 25
                    //   { value: 1 }, { value: 1 },
                    //   // Day 26
                    //   { value: 1 }, { value: 1 },
                    //   // Day 27
                    //   { value: 1 }, { value: 1 },
                    //   // Day 28
                    //   { value: 1 }, { value: 1 },
                    //   // Day 29
                    //   { value: 1 }, { value: 1 },
                    //   // Day 30
                    //   { value: 1 }, { value: 1 }
                    // ]}

                    color1="#0188BD"  // Progesterone (Blue)
                    color2="#FF69B4"  // Estrogen (Pink)
                    color3="#9370DB"  // Testosterone (Purple)
                    color4="#FFC0C0"  // LH (Black)
                    curved
                    thickness={2.5}
                    hideDataPoints={true}
                    showVerticalLines={false}
                    yAxisThickness={0}
                    xAxisThickness={0}
                    hideRules
                    height={200}
                    maxValue={10}
                    spacing={20}
                    adjustToWidth={true}
                    isAnimated
                    initialSpacing={0}
                    animationDuration={900}
                    hideYAxisText
                  />
                </View>
              </View>


              <View style={styles.dayScaleContainer}>
                {Array.from({ length: ILLUSTRATIVE_CYCLE_DAYS }, (_, i) => (
                  <View key={i} style={styles.dayScaleLine} />
                ))}
              </View>


              <View style={[styles.todayDateLabel, {
                left: todayDateLabelLeft, display: showCycleMarker ? "flex" : "none"
              }]}>
                <Text style={styles.todayDateText}>{todayLabel}</Text>
              </View>
            </View>
          </ScrollView>

        </View>), [data?.cycle, actualCycleDay, showCycleMarker, todayLabel, todayVerticalLineLeft, hormoneCharacterLeft, progesteroneTop, estrogenTop, testosteroneTop, todayDateLabelLeft, loading && !data]);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView ref={pageScrollRef} style={styles.scrollView} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={loading && !!data} onRefresh={() => setReloadKey(value => value + 1)} tintColor="#C17EC9" colors={['#C17EC9']} />}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Insights on top concerns</Text>
        </View>

        <View style={styles.titleSection}>
          {renderPrevButton()}
          <TouchableOpacity style={styles.concernSelector} onPress={() => setShowConcernModal(true)} accessibilityRole="button" accessibilityLabel="Choose concern to view"><Text style={styles.mainTitle} numberOfLines={2}>{selectedConcern || "Your concern"}</Text></TouchableOpacity>
          {renderNextButton()}
        </View>

        {renderMonthSelector()}

        <Text style={styles.snapshotText}>{loading && data ? 'Updating your records…' : data
          ? `Updated ${new Date(data.loadedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : ''}</Text>

        {renderProgressChart()}

        {loadError && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Retry loading insights" onPress={() => setReloadKey(value => value + 1)}><Text style={styles.progressText}>{loadError} Tap to retry.</Text></TouchableOpacity>}
        {!!data?.failedSections.length && !loadError && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Retry unavailable insight records" onPress={() => setReloadKey(value => value + 1)}><Text style={styles.disclaimerText}>Some records could not be loaded. Tap to retry.</Text></TouchableOpacity>}
        {renderDivider('Your daily hormone quests')}



        <View style={styles.actionPlanCard}>
          <Text style={styles.actionPlanText}>
            {data?.assignments ? (data.assignments.total_assignments > 0
              ? `You completed ${data.assignments.completed_assignments} of ${data.assignments.total_assignments} actions for ${parseCalendarDate(data.assignments.date)!.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}.`
              : 'No action plan recorded for this date.') : loading && !data ? 'Loading your plan records…' : 'Your daily action records are not available.'}
          </Text>
          <Text style={styles.disclaimerText}>Daily plan · all concerns</Text>


          <View style={styles.hormoneQuestsContainer}>

            <FlatList
              horizontal
              data={quests}
              keyExtractor={(item) => item.id}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.hormoneQuestsList}
              ItemSeparatorComponent={() => <View style={styles.hormoneQuestSeparator} />}
              snapToInterval={responsiveWidth(77.5)}
              decelerationRate="fast"
              snapToAlignment="start"
              renderItem={({ item }) =>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Learn about ${item.title}, ${item.progress} of ${item.total} assigned actions completed`}
                  onPress={() => {
                    navigation.navigate('ChatbotScreen', {
                      conversationContext: {
                        context: 'know_body',
                        initialMessage: `I want to learn about my ${item.title}`,
                        userResponse: `I want to learn about my ${item.title}`
                      }
                    });
                  }}
                  activeOpacity={0.8}
                >
                  <LinearGradient
                    colors={getGradientColors(item.bgColor)}
                    start={{ x: 0.4, y: 0.18 }}
                    end={{ x: 0.5, y: 1.5 }}
                    style={styles.hormoneQuest}
                  >
                    <View style={styles.hormoneQuestContent}>
                      <View style={styles.hormoneInfo}>
                        <Text style={[styles.hormoneTitle, { color: item.color }]}>{item.title}</Text>
                        <Text style={styles.hormoneDescription}>{item.description}</Text>
                      </View>
                      <View style={styles.actionPlanHormoneCharacter}>

                        <Image
                          source={getCharacterImage(item.title)}
                          style={styles.actionPlanCharacterImage}
                          resizeMode="contain"
                        />
                      </View>
                    </View>

                    <View style={styles.progressSection}>
                      <View style={styles.progressBarContainer}>
                        <View style={[styles.progressBar, { backgroundColor: item.progessColor, width: `${(item.progress / item.total) * 100}%` }]} />
                      </View>
                      <View style={styles.progressInfo}>
                        <Text style={styles.hormoneProgressText}>{item.progress}/{item.total} actions completed</Text>
                        <Ionicons name="chevron-forward" size={16} color="#949494" />
                      </View>
                    </View>
                  </LinearGradient>
                </TouchableOpacity>
              }

            />
          </View>
        </View>

        {renderDivider('What you noticed')}

        <View style={styles.factorHistory}>
          <Text style={styles.factorScope}>{selectedConcern || 'Your concern'} · {monthLabel(selectedMonth)}</Text>
          {loading && !data ? <Text style={styles.disclaimerText}>Loading your check-in observations…</Text>
            : data?.trends === null || !data ? <Text style={styles.disclaimerText}>Your check-in observations could not be loaded.</Text>
            : !factorHistory.detailsAvailable ? <Text style={styles.disclaimerText}>Detailed factor history is not available for these check-ins yet.</Text>
            : factorHistory.mentions.length ? factorHistory.mentions.map(factor => <View key={factor.key} style={styles.factorRow}>
              <View style={[styles.factorDot, { backgroundColor: factor.helpful && factor.difficult ? '#A29AEA' : factor.helpful ? '#84BD98' : '#D482B9' }]} />
              <View style={styles.factorCopy}>
                <Text style={styles.factorLabel}>{factor.label}</Text>
                {!!factor.helpful && <Text style={styles.factorCount}>Reported as helpful in {factor.helpful} check-in{factor.helpful === 1 ? '' : 's'}</Text>}
                {!!factor.difficult && <Text style={styles.factorCount}>Reported as difficult in {factor.difficult} check-in{factor.difficult === 1 ? '' : 's'}</Text>}
              </View>
            </View>) : <Text style={styles.disclaimerText}>No factors recorded for this concern in {monthLabel(selectedMonth)}.</Text>}
        </View>
        <Text style={styles.disclaimerText}>Reported alongside your check-ins; these records do not establish cause.</Text>

        {renderCycleDivider('Your cycle phase estimate')}

        {cycleCard}

        {renderDivider('Your records at a glance')}

        <View style={styles.concernCard}>
          <View style={styles.concernHeader}>
            <View style={styles.concernDot} />
            <Text style={styles.concernTitle}>From your saved activity</Text>
          </View>


          <FlatList
            horizontal
            data={[
              { id: 'c1', label: 'Latest rating', value: ratings.length ? `${ratings[ratings.length - 1].severity}/9` : '—', description: `${selectedConcern || 'Concern'} · ${monthLabel(selectedMonth)}`, color: '#C76B96', bgColor: '#FB90BB', image: Images.EstrogenBothHand },
              { id: 'c2', label: 'Actions completed', value: data?.summary ? String(data.summary.total_completed) : '—', description: 'Across your recorded plans', color: '#0E8FC1', bgColor: '#CBF0FF', image: Images.ProgesteroneBothHand },
              { id: 'c3', label: 'Current streak', value: data?.summary ? `${data.summary.current_streak} ${data.summary.current_streak === 1 ? 'day' : 'days'}` : '—', description: data?.summary ? `Best streak: ${data.summary.longest_streak} ${data.summary.longest_streak === 1 ? 'day' : 'days'}` : 'Streak record unavailable', color: '#B27B53', bgColor: '#FFA569', image: Images.CortisolBothHand },
            ]}
            keyExtractor={(item) => item.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.concernSliderContainer}
            ItemSeparatorComponent={() => <View style={{ width: responsiveWidth(3) }} />}
            snapToInterval={responsiveWidth(48)}
            decelerationRate="fast"
            snapToAlignment="start"
            renderItem={({ item }) => (
              <LinearGradient
                colors={getGradientColors(item.bgColor)}
                start={{ x: 0.4, y: 0.18 }}
                end={{ x: 0.5, y: 1.5 }}
                style={styles.concernSlide}
              >
                <View style={styles.concernSlideHeader}>
                  <Image source={item.image} style={styles.concernSlideImage} resizeMode="contain" />
                  <Text style={[styles.recordValue, { color: item.color }]}>{item.value}</Text>
                </View>
                <Text style={styles.recordLabel}>{item.label}</Text>
                <Text style={styles.concernSlideDescription}>{item.description}</Text>
              </LinearGradient>
            )}
          />
        </View>

        {renderDivider('Other recorded concerns')}

        <View style={styles.watchOutContainer}>
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={concerns.filter(value => concernKey(value) !== concernKey(selectedConcern)).map(value => ({ id: value, emoji: '📝', label: value }))}
            ListEmptyComponent={<Text style={styles.disclaimerText}>No other concerns recorded.</Text>}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <TouchableOpacity style={{ marginRight: responsiveWidth(4) }} accessibilityRole="button" accessibilityLabel={`View ${item.label} history`}
                onPress={() => { setSelectedConcern(item.label); pageScrollRef.current?.scrollTo({ y: 0, animated: true }); }}>
                {renderActionItem(item.emoji, item.label)}
              </TouchableOpacity>
            )}
            contentContainerStyle={{
              paddingLeft: 0,
              paddingRight: responsiveWidth(5),
            }}
          />
        </View>
      </ScrollView>

      <Modal visible={showConcernModal} transparent animationType="fade" onRequestClose={() => setShowConcernModal(false)}>
        <View style={styles.modalOverlay}><View style={styles.modalContent}>
          <Text style={styles.modalTitle}>Choose a concern to view</Text>
          <Text style={styles.modalMessage}>View the check-in history recorded for each concern.</Text>
          <ScrollView style={styles.filterList} contentContainerStyle={styles.filterListContent}>
            {concerns.map(concern => <TouchableOpacity key={concern} style={[styles.filterOption, concernKey(concern) === concernKey(selectedConcern) && styles.filterOptionSelected]}
              accessibilityRole="radio" accessibilityLabel={concern} accessibilityState={{ checked: concernKey(concern) === concernKey(selectedConcern) }}
              onPress={() => { setSelectedConcern(concern); setShowConcernModal(false); }}>
              <Text style={styles.filterOptionText}>{concern}</Text>
              <Ionicons name={concernKey(concern) === concernKey(selectedConcern) ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={concernKey(concern) === concernKey(selectedConcern) ? '#8A64B5' : '#C8C3CF'} />
            </TouchableOpacity>)}
          </ScrollView>
          <TouchableOpacity style={styles.modalButtonPrimary} accessibilityRole="button" onPress={() => setShowConcernModal(false)}><Text style={styles.modalButtonPrimaryText}>Done</Text></TouchableOpacity>
        </View></View>
      </Modal>
      <Modal visible={showMonthModal} transparent animationType="fade" onRequestClose={() => setShowMonthModal(false)}>
        <View style={styles.modalOverlay}><View style={styles.modalContent}>
          <Text style={styles.modalTitle}>Choose a month</Text>
          <ScrollView style={styles.filterList} contentContainerStyle={styles.filterListContent}>
            {months.map(month => <TouchableOpacity key={month} style={[styles.filterOption, month === selectedMonth && styles.filterOptionSelected]}
              accessibilityRole="radio" accessibilityLabel={monthLabel(month)} accessibilityState={{ checked: month === selectedMonth }}
              onPress={() => { monthChosenRef.current = true; setSelectedMonth(month); setShowMonthModal(false); }}>
              <Text style={styles.filterOptionText}>{monthLabel(month)}</Text>
              <Ionicons name={month === selectedMonth ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={month === selectedMonth ? '#8A64B5' : '#C8C3CF'} />
            </TouchableOpacity>)}
          </ScrollView>
          <TouchableOpacity style={styles.modalButtonPrimary} accessibilityRole="button" onPress={() => setShowMonthModal(false)}><Text style={styles.modalButtonPrimaryText}>Done</Text></TouchableOpacity>
        </View></View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  recordValue: { flex: 1, fontFamily: 'NotoSerif600', fontSize: moderateScale(23), textAlign: 'center' },
  recordLabel: { fontFamily: 'Inter500', fontSize: 12, lineHeight: 18, color: '#504557', textAlign: 'center', marginBottom: 8 },
  concernSelector: { flex: 1, paddingHorizontal: scale(8), minHeight: 44, justifyContent: 'center' },
  filterList: { width: '100%', maxHeight: verticalScale(300), marginBottom: verticalScale(16) },
  filterListContent: { gap: verticalScale(8) },
  filterOption: { minHeight: 48, paddingVertical: verticalScale(12), paddingHorizontal: scale(14), borderRadius: 14, backgroundColor: '#FAF9FC', borderWidth: 1, borderColor: '#F0EDF4', flexDirection: 'row', alignItems: 'center', gap: 12 },
  filterOptionSelected: { backgroundColor: '#F1EBFA', borderColor: '#D9C8EA' },
  filterOptionText: { flex: 1, color: '#51485F', fontFamily: 'Inter500', fontSize: 14, lineHeight: 21 },
  snapshotText: { color: '#949494', fontFamily: 'Inter400', fontSize: 10, textAlign: 'right', marginHorizontal: responsiveWidth(5), marginBottom: verticalScale(10) },
  factorHistory: { marginHorizontal: responsiveWidth(5), paddingHorizontal: scale(12), paddingVertical: verticalScale(12) },
  factorScope: { color: '#949494', fontFamily: 'Inter400', fontSize: 11, marginBottom: verticalScale(12) },
  factorRow: { flexDirection: 'row', paddingVertical: verticalScale(10), alignItems: 'flex-start' },
  factorDot: { width: 8, height: 8, borderRadius: 4, marginTop: 5, marginRight: 12 },
  factorCopy: { flex: 1 },
  factorLabel: { color: '#404040', fontFamily: 'Inter500', fontSize: 14, lineHeight: 20 },
  factorCount: { color: '#6F6F6F', fontFamily: 'Inter400', fontSize: 11, lineHeight: 17, marginTop: 3 },
  container: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: verticalScale(80),
  },
  header: {
    paddingHorizontal: responsiveWidth(5),
    paddingTop: verticalScale(10),
    paddingBottom: verticalScale(15),
  },
  headerTitle: {
    fontSize: moderateScale(14, 1.5),
    // fontFamily: 'NotoSerif-Medium',
    fontFamily: "NotoSerif500",
    // fontFamily: 'Inter500',
    color: '#000000',
    textAlign: 'center',
    lineHeight: moderateScale(21, 1.5), // 150% of 14px
    letterSpacing: 0,
  },
  titleSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: responsiveWidth(5),
    paddingBottom: verticalScale(15),
  },
  navButton: {
    width: scale(36),
    height: scale(36),
    justifyContent: 'center',
    alignItems: 'center',
  },
  mainTitle: {
    fontSize: moderateScale(22, 1.5),
    // fontFamily: 'NotoSerif-SemiBold',
    fontFamily: "NotoSerif600",
    // fontFamily: 'Inter600',
    color: '#000000',
    textAlign: 'center',
    lineHeight: moderateScale(27.5, 1.5), // 125% of 22px
    letterSpacing: 0,
  },
  monthSelector: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: responsiveWidth(5),
    paddingBottom: verticalScale(20),
  },
  monthText: {
    fontSize: moderateScale(12, 1.5),

    fontFamily: 'Inter400',
    color: '#000000',
    lineHeight: moderateScale(15, 1.5), // 125% of 12px
    letterSpacing: 0,
    textAlignVertical: 'center',
  },
  monthDropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 0.5,
    borderColor: '#949494',
    borderRadius: 20,
    paddingHorizontal: responsiveWidth(2.5),
    paddingVertical: responsiveHeight(0.7),
  },
  monthDropdownText: {
    fontSize: moderateScale(12, 1.5),
    fontFamily: FONTS['Inter-Regular'],
    color: '#6F6F6F',
    marginRight: responsiveWidth(1),
  },
  progressCard: {
    backgroundColor: '#ffffff',
    marginHorizontal: responsiveWidth(5),
    // marginBottom: responsiveHeight(2),
    paddingVertical: verticalScale(20),
    paddingHorizontal: scale(8),
    borderRadius: 10,
    shadowColor: '#868585',
    shadowOffset: { width: 0, height: Platform.OS === 'ios' ? 2 : 3 },
    shadowOpacity: Platform.OS === 'ios' ? 0.2 : 0.6,
    shadowRadius: Platform.OS === 'ios' ? 6 : 10,
    elevation: Platform.OS === 'ios' ? 2 : 6,
  },
  progressText: {
    fontSize: moderateScale(14, 1.5),
    // fontFamily: 'NotoSerif-Medium',
    fontFamily: "NotoSerif500",
    // fontFamily: 'Inter500',
    color: '#000000',
    textAlign: 'center',
    lineHeight: moderateScale(21, 1.5), // 150% of 14px
    letterSpacing: 0,
    marginBottom: responsiveHeight(2.5),
  },
  highlightText: {
    color: '#C17EC9',
  },
  chartContainer: {
    alignItems: 'center',
  },
  chartVisualization: {
    marginBottom: responsiveHeight(1),
    position: 'relative',
  },
  chartVisualizationContainer: {
    height: 150,
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  barsContainer: {
    flexDirection: 'row',
    height: 150,
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    width: '100%',
  },
  chartBar: {
    backgroundColor: '#F7F7FF',
    height: 150,
    borderRadius: 6,
    justifyContent: 'flex-start',
    alignItems: 'center',
    paddingTop: 6,
    maxHeight: 150,
  },
  standardBar: {
    flex: 1,
    marginHorizontal: 2,
  },
  wideBar: {
    flex: 1.5,
    marginHorizontal: 2,
  },
  barLabel: {
    fontSize: 12,
    fontFamily: FONTS['Inter-Regular'],
    color: '#DDC2E9',
    textAlign: 'center',
  },
  lineGraphOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    pointerEvents: 'none',
  },
  lineGraph: {
    position: 'relative',
    width: '100%',
    height: '100%',
  },
  lineSegment: {
    position: 'absolute',
    height: 2,
    backgroundColor: '#DDC2E9',
    borderRadius: 1,
  },
  dataPoint: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#DDC2E9',
  },
  chartLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    paddingHorizontal: responsiveWidth(5),
  },
  chartLabel: {
    fontSize: moderateScale(12, 1.5),
    fontFamily: FONTS['Inter-SemiBold'],
    color: '#949494',
    textAlign: 'center',
  },
  dividerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: verticalScale(20),
    paddingHorizontal: responsiveWidth(5),
  },
  dividerLineContainer: {
    flex: 1,
    height: 1,
    justifyContent: 'center',
  },
  dividerLine: {
    height: 1,
    backgroundColor: '#949494',
    width: '100%',
  },
  dividerText: {
    fontSize: moderateScale(12, 1.5),
    fontFamily: FONTS['Inter-Regular'],
    color: '#949494',
    marginHorizontal: responsiveWidth(2.5),
  },
  cycleDividerText: {
    fontSize: moderateScale(14, 1.5),
    // fontFamily: 'NotoSerif-Medium',
    fontFamily: "NotoSerif500",
    // fontFamily: 'Inter500',
    color: '#000000',
    textAlign: 'center',
    lineHeight: moderateScale(21, 1.5), // 150% of 14px
    letterSpacing: 0,
    marginHorizontal: responsiveWidth(2.5),
  },
  actionPlanCard: {
    backgroundColor: '#ffffff',
    marginHorizontal: responsiveWidth(5),
    // marginBottom: responsiveHeight(2),
    paddingVertical: verticalScale(20),
    paddingHorizontal: scale(8),
    borderRadius: 10,
    shadowColor: '#868585',
    shadowOffset: { width: 0, height: Platform.OS === 'ios' ? 2 : 3 },
    shadowOpacity: Platform.OS === 'ios' ? 0.15 : 0.5,
    shadowRadius: Platform.OS === 'ios' ? 6 : 10,
    elevation: Platform.OS === 'ios' ? 2 : 5,
    zIndex: 300,
  },
  actionPlanText: {
    fontSize: moderateScale(14, 1.5),
    // fontFamily: 'NotoSerif-Medium',
    fontFamily: "NotoSerif500",
    // fontFamily: 'Inter500',
    color: '#000000',
    textAlign: 'center',
    lineHeight: moderateScale(21, 1.5), // 150% of 14px
    letterSpacing: 0,
    marginBottom: scale(20),
  },
  hormoneQuestsContainer: {
    marginBottom: 0,
  },
  hormoneQuestsList: {
    paddingLeft: 0,
    // paddingRight: responsiveWidth(1),
    paddingRight: responsiveWidth(5),
  },
  hormoneQuestSeparator: {
    width: responsiveWidth(2.5),
  },
  hormoneQuest: {
    borderRadius: 10,
    padding: responsiveWidth(5),
    width: responsiveWidth(75),
    marginBottom: responsiveHeight(1),
  },
  hormoneQuestContent: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: responsiveHeight(2),
  },
  hormoneInfo: {
    flex: 1,
    marginRight: scale(12),
  },
  hormoneTitle: {
    fontSize: moderateScale(14, 1.5),
    // fontFamily: 'NotoSerif-Medium',
    fontFamily: "NotoSerif500",
    // fontFamily: 'Inter500',
    color: '#000000',
    // textAlign: 'center',
    lineHeight: moderateScale(21, 1.5), // 150% of 14px
    letterSpacing: 0,
    marginBottom: responsiveHeight(1),
  },
  hormoneDescription: {
    fontSize: moderateScale(11, 1),
    lineHeight: moderateScale(17, 1),
    fontFamily: FONTS['Inter-Regular'],
    color: '#6F6F6F',
  },
  progressSection: {
    marginTop: responsiveHeight(1),
  },
  progressBarContainer: {
    height: 10,
    backgroundColor: 'rgba(214, 214, 214, 0.4)',
    borderRadius: 15,
    marginBottom: verticalScale(10),
  },
  progressBar: {
    height: '100%',
    borderRadius: 15,
  },
  progressInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  hormoneProgressText: {
    fontSize: moderateScale(12, 1.5),
    fontFamily: FONTS['Inter-Regular'],
    color: '#949494',
    textAlign: 'center',
    lineHeight: 15,
  },
  actionItemsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: responsiveWidth(8),
    marginBottom: responsiveHeight(1),
  },
  actionItem: {
    alignItems: 'center',
    width: responsiveWidth(22),
  },
  actionIcon: {
    width: scale(40),
    height: scale(40),
    backgroundColor: '#ffe1e7',
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: responsiveHeight(0.5),
  },
  actionEmoji: {
    fontSize: moderateScale(22, 1.5),
  },
  actionLabel: {
    fontSize: moderateScale(12, 1.5),
    fontFamily: FONTS['Inter-Regular'],
    color: '#000000',
    textAlign: 'center',
  },
  disclaimerText: {
    fontSize: moderateScale(10, 1.5),
    fontFamily: FONTS['Inter-Regular'],
    color: '#949494',
    textAlign: 'center',
    marginVertical: scale(12),
    paddingHorizontal: scale(12),
    lineHeight: moderateScale(16, 1),
  },
  cycleCard: {
    backgroundColor: '#ffffff',
    marginHorizontal: responsiveWidth(5),
    // marginBottom: responsiveHeight(2),
    paddingHorizontal: responsiveWidth(2),
    paddingTop: verticalScale(20),
    paddingBottom: verticalScale(40),
    borderRadius: 10,
    shadowColor: '#868585',
    shadowOffset: { width: 0, height: Platform.OS === 'ios' ? 2 : 3 },
    shadowOpacity: Platform.OS === 'ios' ? 0.15 : 0.5,
    shadowRadius: Platform.OS === 'ios' ? 6 : 10,
    elevation: Platform.OS === 'ios' ? 2 : 5,
  },
  cycleText: {
    fontSize: moderateScale(14, 1.5),
    // fontFamily: 'NotoSerif-Medium',
    fontFamily: "NotoSerif500",
    // fontFamily: 'Inter500',
    color: '#000000',
    textAlign: 'center',
    lineHeight: moderateScale(21, 1.5), // 150% of 14px
    letterSpacing: 0,
    marginBottom: responsiveHeight(2),
  },
  concernCard: {
    backgroundColor: '#ffffff',
    marginHorizontal: responsiveWidth(5),
    // marginTop: verticalScale(10),
    // marginBottom: verticalScale(10),
    paddingVertical: verticalScale(20),
    paddingHorizontal: scale(8),
    borderRadius: 10,
    shadowColor: '#868585',
    shadowOffset: { width: 0, height: Platform.OS === 'ios' ? 2 : 3 },
    shadowOpacity: Platform.OS === 'ios' ? 0.15 : 0.5,
    shadowRadius: Platform.OS === 'ios' ? 6 : 10,
    elevation: Platform.OS === 'ios' ? 2 : 5,
  },
  concernHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginBottom: verticalScale(20),
  },
  concernDot: {
    width: scale(12),
    height: scale(12),
    borderRadius: scale(6),
    backgroundColor: '#FF3B30',
    marginRight: responsiveWidth(1.5),
  },
  concernTitle: {
    fontSize: moderateScale(14, 1.5),
    // fontFamily: 'NotoSerif-Medium',
    fontFamily: "NotoSerif500",
    // fontFamily: 'Inter500',
    color: '#000000',
    textAlign: 'center',
    lineHeight: moderateScale(21, 1.5), // 150% of 14px
    letterSpacing: 0,
  },
  concernSliderContainer: {
    paddingLeft: 0,
    paddingRight: responsiveWidth(5),
    paddingBottom: responsiveHeight(1),
  },
  concernSlide: {
    width: responsiveWidth(45),
    borderRadius: 10,
    backgroundColor: '#F7F7FF',
    padding: responsiveWidth(4),
  },
  concernSlideDraft: {
    width: responsiveWidth(60),
    borderRadius: 10,
    backgroundColor: '#F7F7FF',
    padding: responsiveWidth(5),
  },
  concernSlideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: responsiveHeight(1),
  },
  concernSlideImage: {
    width: scale(52),
    height: scale(52),
    marginRight: responsiveWidth(1),
  },
  concernSlideArrow: {
    marginLeft: responsiveWidth(2),
    fontSize: moderateScale(28, 1.5),
    lineHeight: moderateScale(30, 1.5),
    fontFamily: FONTS['Inter-Bold'],
    color: '#404040',
  },
  concernSlideArrowIcon: {
    marginLeft: responsiveWidth(1),
  },
  concernSlideDescription: {
    fontSize: moderateScale(12, 1.5),
    fontFamily: FONTS['Inter-Regular'],
    color: '#6F6F6F',
    lineHeight: moderateScale(15, 1.5),
    textAlign: 'center',
  },

  // Cycle Phase Chart Styles



  cyclePhaseChartScrollView: {
    height: 270, // Height for chart + day labels + date label
  },

  cyclePhaseChartScrollContent: {
    paddingHorizontal: 10,
    // minWidth: 1200, // Ensure enough width for 28 days × 40px spacing
  },

  dayScaleContainer: {
    flexDirection: 'row',
    paddingHorizontal: 14,
  },


  dayScaleLine: {
    width: 1,
    height: 8,
    backgroundColor: '#DDC2E9',
    marginHorizontal: 19.5, // (40 - 1) / 2 = 19.5 to center the line
  },


  barLabelText: {
    fontSize: moderateScale(12, 1.5),
    fontFamily: FONTS['Inter-SemiBold'],
    color: '#333',
    textAlign: 'center',
  },

  chartWithOverlay: {
    position: 'relative',
    overflow: 'visible',
  },

  lineChartOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 1120, // 56 half-days × 20px spacing = 1120px
    height: 200,
    pointerEvents: 'none',
    overflow: 'visible',
    zIndex: 50,
  },

  todayVerticalLine: {
    position: 'absolute',
    top: 40,
    bottom: 0, // Start from bottom X-axis
    // left position is set dynamically based on currentCycleDay
    height: 200, // Full height from X-axis to top
    width: 1,
    pointerEvents: 'none',
  },

  todayLine: {
    width: 1,
    height: 200,
    backgroundColor: '#949494',
  },


  todayDateLabel: {
    position: 'absolute',
    bottom: 0, // Position below the X-axis
    // left position is set dynamically based on currentCycleDay
    alignItems: 'center',
  },

  todayDateText: {
    fontSize: moderateScale(10, 1.5),
    fontFamily: FONTS['Inter-Regular'],
    color: '#949494',
    textAlign: 'center',
  },

  // Chart-specific hormone character styles
  chartHormoneCharacters: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    pointerEvents: 'none',
    zIndex: 200,
  },

  chartHormoneCharacter: {
    position: 'absolute',
    width: 42,
    height: 42,
    zIndex: 100,
  },

  chartCharacterImage: {
    width: 45,
    height: 45,
  },

  // Action plan specific hormone character styles
  actionPlanHormoneCharacter: {
    width: scale(60),
    height: scale(60),
    borderRadius: scale(25),
    justifyContent: 'center',
    alignItems: 'center',
  },

  actionPlanCharacterImage: {
    width: scale(60),
    height: scale(60),
  },

  watchOutContainer: {
    paddingHorizontal: responsiveWidth(5),
    paddingBottom: verticalScale(40),
  },

  // Modal styles for concern change popup
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: scale(20),
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: moderateScale(20),
    padding: moderateScale(24),
    width: '100%',
    maxWidth: scale(320),
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: moderateScale(18),

    color: '#333',
    textAlign: 'center',
    marginBottom: verticalScale(12),
    fontFamily: FONTS['Inter-SemiBold'],
  },
  modalMessage: {
    fontSize: moderateScale(14),
    color: '#666',
    textAlign: 'center',
    lineHeight: moderateScale(22),
    marginBottom: verticalScale(24),
    fontFamily: FONTS['Inter-Regular'],
  },
  modalButtons: {
    width: '100%',
    gap: verticalScale(12),
  },
  modalButtonPrimary: {
    backgroundColor: '#A29AEA',
    paddingVertical: verticalScale(14),
    paddingHorizontal: scale(24),
    borderRadius: moderateScale(12),
    alignItems: 'center',
  },
  modalButtonPrimaryText: {
    color: '#FFFFFF',
    fontSize: moderateScale(16),

    fontFamily: FONTS['Inter-SemiBold'],
  },
  modalButtonSecondary: {
    backgroundColor: '#F5F5F5',
    paddingVertical: verticalScale(14),
    paddingHorizontal: scale(24),
    borderRadius: moderateScale(12),
    alignItems: 'center',
  },
  modalButtonSecondaryText: {
    color: '#666',
    fontSize: moderateScale(14),

    textAlign: 'center',
    fontFamily: FONTS['Inter-Medium'],
  },
});

export default InsightScreen;
