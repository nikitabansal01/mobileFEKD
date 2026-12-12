import React, { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    Modal,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View
} from 'react-native';
import { responsiveFontSize, responsiveHeight, responsiveWidth } from 'react-native-responsive-dimensions';
import Images from '../assets/images';
import SimpleDatePicker from './SimpleDatePicker';
import { loadCycleCalendarMonth, savePeriodStart, CycleCalendarMonth } from '../services/cycleCalendarService';
import { calendarKey, shiftCalendarMonth } from '../utils/cycleCalendar';
import { parseCalendarDate } from '../utils/calendarDate';

interface CalendarBottomSheetProps {
  visible: boolean;
  onClose: () => void;
  onUpdated?: (cycle: import('../services/homeService').CycleInfo) => void;
}

const CalendarBottomSheet: React.FC<CalendarBottomSheetProps> = ({ visible, onClose, onUpdated }) => {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [calendar, setCalendar] = useState<CycleCalendarMonth | null>(null);
  const [selectedDate, setSelectedDate] = useState(calendarKey(new Date()));
  const [selectedByUser, setSelectedByUser] = useState(false);
  const [showPeriodPicker, setShowPeriodPicker] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const saveController = useRef<AbortController | null>(null);
  const monthKey = calendarKey(currentMonth).slice(0, 7);
  const selectedDay = calendar?.days.find(day => day.date === selectedDate);

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    setLoading(true); setError(''); setCalendar(null);
    void loadCycleCalendarMonth(monthKey, controller.signal).then(data => {
      if (controller.signal.aborted) return;
      setCalendar(data);
      setSelectedDate(previous => previous.slice(0, 7) === monthKey ? previous : `${monthKey}-01`);
    }).catch(failure => { if (!controller.signal.aborted) setError('Your calendar could not be loaded. Check your connection and retry.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [visible, monthKey, reload]);

  useEffect(() => {
    if (!visible) {
      saveController.current?.abort();
      saveController.current = null;
      setSaving(false);
      setShowPeriodPicker(false);
    }
    return () => saveController.current?.abort();
  }, [visible]);

  const openPeriodPicker = () => {
    if (saving || loading) return;
    if (!calendar?.cycle_info.can_update_period) {
      Alert.alert('Cycle calendar', error || 'Updating your period information is not available yet.', [
        { text: 'Close', style: 'cancel' }, { text: 'Retry', onPress: () => setReload(value => value + 1) },
      ]);
      return;
    }
    setShowPeriodPicker(true);
  };
  const saveDate = async (date: Date) => {
    if (saveController.current && !saveController.current.signal.aborted) return;
    const controller = new AbortController(); saveController.current = controller;
    setSaving(true);
    try {
      const info = await savePeriodStart(calendarKey(date), controller.signal);
      if (controller.signal.aborted) return;
      onUpdated?.(info); setCurrentMonth(shiftCalendarMonth(date, 0)); setSelectedDate(calendarKey(date)); setReload(value => value + 1);
    } catch (failure) { if (!controller.signal.aborted) Alert.alert('Period information', failure instanceof Error ? failure.message : 'The date could not be saved. Please try again.'); }
    finally {
      if (saveController.current === controller) {
        saveController.current = null;
        setSaving(false);
      }
    }
  };
  const dateKey = (day: number, month: Date) => calendarKey(new Date(month.getFullYear(), month.getMonth(), day));
  const close = () => { if (!saving) { setShowPeriodPicker(false); onClose(); } };


  // Reset to current month when modal opens
  useEffect(() => {
    if (visible) {
      setCurrentMonth(new Date());
      setSelectedByUser(false);
    }
  }, [visible]);

  // Navigate to previous month
  const canGoPrevious = !saving && monthKey > '1900-01';
  const canGoNext = !saving && monthKey < '2100-12';
  const goToPreviousMonth = () => { if (canGoPrevious) setCurrentMonth(value => shiftCalendarMonth(value, -1)); };
  const goToNextMonth = () => { if (canGoNext) setCurrentMonth(value => shiftCalendarMonth(value, 1)); };

  const getDaysInMonth = (date: Date) => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    const startingDayOfWeek = firstDay.getDay();

    const days = [];
    
    // Add empty cells for days before the first day of the month
    for (let i = 0; i < startingDayOfWeek; i++) {
      days.push(null);
    }
    
    // Add days of the month
    for (let day = 1; day <= daysInMonth; day++) {
      days.push(day);
    }
    
    return days;
  };

  const getMonthName = (date: Date) => {
    return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  };

  const getCyclePhase = (day: number, month: Date) => {
    const phase = calendar?.days.find(record => record.date === dateKey(day, month))?.phase || '';
    if (/menses|menstrual/i.test(phase)) return 'periods';
    if (/follicular/i.test(phase)) return 'follicular';
    if (/ovulation/i.test(phase)) return 'ovulation';
    if (/luteal/i.test(phase)) return 'luteal';
    return 'unknown';
  };
  const hasPeriodOnDay = (day: number, month: Date) => calendar?.days.some(record => record.date === dateKey(day, month) && record.reported_period_start) || false;
  const isOnPeriod = (day: number, month: Date) => getCyclePhase(day, month) === 'periods';

  const getCycleColor = (phase: string) => {
    switch (phase) {
      case 'periods': return '#bb4471';
      case 'follicular': return '#ffcf00';
      case 'ovulation': return '#7ae071';
      case 'luteal': return '#d5d5d5';
      default: return 'transparent';
    }
  };

  const isToday = (day: number) => {
    const today = new Date();
    return (
      day === today.getDate() &&
      currentMonth.getMonth() === today.getMonth() &&
      currentMonth.getFullYear() === today.getFullYear()
    );
  };

  const renderCalendarDay = (day: number | null, index: number) => {
    if (day === null) {
      return <View key={index} style={styles.emptyDay} />;
    }

    const phase = getCyclePhase(day, currentMonth);
    const color = getCycleColor(phase);
    const isCurrentDay = isToday(day);
    const hasPeriod = hasPeriodOnDay(day, currentMonth);
    const isPeriodDay = isOnPeriod(day, currentMonth);

    return (
      <TouchableOpacity
        key={index}
        onPress={() => { setSelectedDate(dateKey(day, currentMonth)); setSelectedByUser(true); }}
        accessibilityRole="button"
        accessibilityLabel={`${dateKey(day, currentMonth)}${phase !== 'unknown' ? `, estimated ${phase} phase` : ''}${hasPeriod ? ', reported period start' : ''}`}
        accessibilityState={{ selected: selectedDate === dateKey(day, currentMonth), disabled: saving }}
        disabled={saving}
        style={[
          styles.dayContainer,
          {
            borderColor: color,
            backgroundColor: isCurrentDay ? '#ffd933' : 'transparent',
            borderStyle: isPeriodDay ? 'dashed' : 'solid',
          },
        ]}
      >
        {isCurrentDay ? (
          <View style={styles.todayContainer}>
            <Text style={styles.todayLabel}>Today</Text>
            <Text style={styles.todayNumber}>{day}</Text>
          </View>
        ) : hasPeriod ? (
          <View style={styles.periodContainer}>
            <Text style={styles.periodIcon}>🩸</Text>
          </View>
        ) : (
          <Text style={styles.dayNumber}>{day}</Text>
        )}
      </TouchableOpacity>
    );
  };

  const days = getDaysInMonth(currentMonth);

  return (
    <>
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={close}
    >
      <View style={styles.overlay}>
        <View style={styles.container}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerContent}>
              <Text style={styles.headerTitle}>My Cycle Calendar</Text>
              <TouchableOpacity onPress={close} disabled={saving} style={styles.closeButton} accessibilityRole="button" accessibilityLabel="Close cycle calendar">
                <Text style={styles.closeIcon}>✕</Text>
              </TouchableOpacity>
            </View>
            
            {/* Legend */}
            <View style={styles.legend}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { borderColor: '#bb4471', borderStyle: 'dashed' }]} />
                <Text style={styles.legendText}>Periods</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { borderColor: '#ffcf00' }]} />
                <Text style={styles.legendText}>Follicular</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { borderColor: '#7ae071' }]} />
                <Text style={styles.legendText}>Ovulation</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { borderColor: '#d5d5d5' }]} />
                <Text style={styles.legendText}>Luteal</Text>
              </View>
            </View>
          </View>

          {/* Calendar */}
          <ScrollView style={styles.calendarContainer} showsVerticalScrollIndicator={false}>
            <View style={styles.calendar}>
              {/* Month Header */}
              <View style={styles.monthHeader}>
                <TouchableOpacity onPress={goToPreviousMonth} disabled={!canGoPrevious} style={styles.navButton} accessibilityRole="button" accessibilityLabel="Previous calendar month">
                  <Text style={styles.navIcon}>‹</Text>
                </TouchableOpacity>
                <Text style={styles.monthText}>{getMonthName(currentMonth)}</Text>
                <TouchableOpacity onPress={goToNextMonth} disabled={!canGoNext} style={styles.navButton} accessibilityRole="button" accessibilityLabel="Next calendar month">
                  <Text style={styles.navIcon}>›</Text>
                </TouchableOpacity>
              </View>

              {/* Day Headers */}
              <View style={styles.dayHeaders}>
                {['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map((day, index) => (
                  <Text key={index} style={styles.dayHeader}>{day}</Text>
                ))}
              </View>

              {/* Calendar Grid */}
              <View style={styles.calendarGrid}>
                {days.map((day, index) => renderCalendarDay(day, index))}
              </View>
            </View>
          </ScrollView>

          {/* Bottom Info */}
          <View style={styles.bottomInfo}>
            <View style={styles.infoCard}>
              <Text style={styles.infoText}>
                {loading ? 'Loading your cycle…' : error ? 'Your cycle information is temporarily unavailable.' : selectedByUser
                  ? selectedDay?.phase ? <>Estimated <Text style={styles.highlightText}>{selectedDay.phase}</Text>{selectedDay.cycle_day ? ` · Day ${selectedDay.cycle_day}` : ''}</> : 'No cycle estimate is available for this date.'
                  : <>Perfect time to tackle <Text style={styles.highlightText}>creative tasks</Text> and <Text style={styles.highlightText}>set new goals!</Text></>}
              </Text>
              <TouchableOpacity style={styles.editButton} onPress={openPeriodPicker} disabled={saving || loading} accessibilityRole="button" accessibilityLabel="Edit period log" accessibilityState={{ disabled: saving || loading, busy: saving }}>
                <View style={styles.editIconContainer}>
                  {saving ? <ActivityIndicator color="#FFFFFF" /> : <Image
                    source={Images.EditIcon}
                    style={styles.editIcon}
                    resizeMode="contain"
                  />}
                </View>
                <Text style={styles.editText}>Edit log</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    <SimpleDatePicker visible={showPeriodPicker} onClose={() => setShowPeriodPicker(false)}
      value={parseCalendarDate(calendar?.cycle_info.last_period_start || selectedDate) || new Date()}
      maximumDate={parseCalendarDate(calendar?.cycle_info.as_of_date || calendarKey(new Date())) || new Date()}
      onDateChange={date => { setShowPeriodPicker(false); void saveDate(date); }} placeholder="Last period start" />
    </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    height: responsiveHeight(80),
    paddingTop: responsiveHeight(2),
  },
  header: {
    paddingHorizontal: responsiveWidth(6),
    paddingBottom: responsiveHeight(1),
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  headerContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: responsiveHeight(1),
  },
  headerTitle: {
    fontSize: responsiveFontSize(1.5),
    fontFamily: 'Inter500',
    color: '#000000',
  },
  closeButton: {
    padding: responsiveWidth(1),
  },
  closeIcon: {
    fontSize: responsiveFontSize(2),
    color: '#000000',
  },
  legend: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingVertical: responsiveHeight(0.5),
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: responsiveWidth(1),
  },
  legendDot: {
    width: responsiveWidth(6),
    height: responsiveWidth(6),
    borderRadius: responsiveWidth(3),
    borderWidth: 2,
  },
  legendText: {
    fontSize: responsiveFontSize(1.2),
    fontFamily: 'Inter400',
    color: '#000000',
  },
  calendarContainer: {
    flex: 1,
    paddingHorizontal: responsiveWidth(4),
  },
  calendar: {
    paddingVertical: responsiveHeight(2),
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: responsiveHeight(1),
    paddingHorizontal: responsiveWidth(4),
  },
  navButton: {
    padding: responsiveWidth(2),
    borderRadius: responsiveWidth(2),
    backgroundColor: '#f5f5f5',
  },
  navIcon: {
    fontSize: responsiveFontSize(2),
    fontFamily: 'Inter500',
    color: '#000000',
  },
  monthText: {
    fontSize: responsiveFontSize(1.4),
    fontFamily: 'Inter400',
    color: '#000000',
    flex: 1,
    textAlign: 'center',
  },
  dayHeaders: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: responsiveHeight(1),
  },
  dayHeader: {
    fontSize: responsiveFontSize(1.2),
    fontFamily: 'Inter400',
    color: 'rgba(0, 0, 0, 0.5)',
    width: responsiveWidth(12),
    textAlign: 'center',
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    gap: responsiveWidth(1.2),
  },
  emptyDay: {
    width: responsiveWidth(12),
    height: responsiveWidth(12),
    marginBottom: responsiveHeight(0.5),
  },
  dayContainer: {
    width: responsiveWidth(12),
    height: responsiveWidth(12),
    borderRadius: responsiveWidth(6),
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: responsiveHeight(0.5),
  },
  dayNumber: {
    fontSize: responsiveFontSize(1.6),
    fontFamily: 'Inter400',
    color: '#000000',
  },
  todayContainer: {
    alignItems: 'center',
  },
  todayLabel: {
    fontSize: responsiveFontSize(1),
    fontFamily: 'Rubik400',
    color: '#000000',
    marginBottom: 2,
  },
  todayNumber: {
    fontSize: responsiveFontSize(1.6),
    fontFamily: 'Inter400',
    color: '#000000',
  },
  periodContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodIcon: {
    fontSize: responsiveFontSize(1.8),
  },
  bottomInfo: {
    paddingHorizontal: responsiveWidth(6),
    paddingVertical: responsiveHeight(2),
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
  },
  infoCard: {
    backgroundColor: 'rgba(255, 245, 207, 0.4)',
    borderColor: '#ffd933',
    borderWidth: 1,
    borderRadius: 12,
    padding: responsiveWidth(4),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  infoText: {
    fontSize: responsiveFontSize(1.2),
    fontFamily: 'Inter400',
    color: '#000000',
    flex: 1,
    marginRight: responsiveWidth(4),
  },
  highlightText: {
    fontFamily: 'Inter500',
    color: '#bb4471',
  },
  editButton: {
    alignItems: 'center',
  },
  editIconContainer: {
    width: responsiveWidth(9),
    height: responsiveWidth(9),
    borderRadius: responsiveWidth(4.5),
    backgroundColor: '#bb4471',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: responsiveHeight(0.5),
    shadowColor: '#ffb6d2',
    shadowOffset: { width: 0, height: 7 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  editIcon: {
    width: responsiveWidth(4),
    height: responsiveWidth(4),
    tintColor: '#ffffff',
  },
  editText: {
    fontSize: responsiveFontSize(1),
    fontFamily: 'Inter500',
    color: '#bb4471',
  },
});

export default CalendarBottomSheet;
