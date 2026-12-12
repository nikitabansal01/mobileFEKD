import { useEffect, useRef, useState } from 'react';
import { getAuth } from 'firebase/auth';
import { Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { responsiveHeight, responsiveWidth } from 'react-native-responsive-dimensions';
import { saveProfileChanges, ProfileDashboard } from '../services/profileDashboardService';
import PrimaryButton from './PrimaryButton';
import TextInputContainer from './customComponent/TextInputContainer';
import OptionButtonsContainer from './customComponent/OptionButtonsContainer';

interface Props {
  mode: 'name' | 'health';
  profile: ProfileDashboard;
  onClose(): void;
  onSaved(profile: ProfileDashboard): void;
}

// Use the existing date-picker modal chrome and onboarding form controls.
export default function ProfileEditModal({ mode, profile, onClose, onSaved }: Props) {
  const uid = useRef(getAuth().currentUser?.uid);
  const request = useRef<AbortController | null>(null);
  const [name, setName] = useState(profile.name);
  const [concern, setConcern] = useState(profile.health?.top_concern || null);
  const [diagnoses, setDiagnoses] = useState(profile.health?.diagnosis || []);
  const [other, setOther] = useState('');
  const [includeOther, setIncludeOther] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => request.current?.abort(), []);
  const diagnosisOptions = [...new Set([...(profile.health?.diagnosis_options || []), ...diagnoses])];
  const save = async () => {
    if (request.current || getAuth().currentUser?.uid !== uid.current) return;
    const controller = new AbortController(); request.current = controller; setBusy(true);
    try {
      const diagnosis = [...new Set([...diagnoses, ...(includeOther ? [`Others: ${other.trim()}`] : [])])];
      const saved = await saveProfileChanges(mode === 'name' ? { name: name.trim() } : { top_concern: concern, diagnosis }, controller.signal);
      if (!controller.signal.aborted && getAuth().currentUser?.uid === uid.current) onSaved({ ...profile, name: saved.name, health: saved.health });
    } catch (error) {
      if (!controller.signal.aborted) Alert.alert('Your profile', error instanceof Error ? error.message : 'Your changes could not be saved. Please try again.');
    } finally { if (request.current === controller) { request.current = null; if (!controller.signal.aborted) setBusy(false); } }
  };
  return <Modal visible transparent animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}>
    <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} disabled={busy} accessibilityRole="button"><Text style={styles.cancel}>Cancel</Text></TouchableOpacity>
          <Text style={styles.title}>{mode === 'name' ? 'Edit name' : 'Your health profile'}</Text>
          <View style={{ width: 48 }} />
        </View>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {mode === 'name' ? <TextInputContainer placeholder="Your name" value={name} onChangeText={setName} autoCapitalize="words" /> : <>
            <Text style={styles.label}>Top concern</Text>
            <OptionButtonsContainer options={profile.health?.concerns || []} selectedValue={concern || ''} onSelect={value => { if (!busy) setConcern(value); }} />
            <Text style={styles.label}>Doctor-reported diagnosis</Text>
            <OptionButtonsContainer options={diagnosisOptions} selectedValue={diagnoses} multiple onSelect={value => { if (!busy) setDiagnoses(previous => previous.includes(value) ? previous.filter(item => item !== value) : [...previous, value]); }} />
            <OptionButtonsContainer options={['Others']} selectedValue={includeOther ? 'Others' : ''} onSelect={() => { if (!busy) setIncludeOther(value => !value); }} />
            {includeOther && <TextInputContainer placeholder="Other diagnosis" value={other} onChangeText={setOther} />}
          </>}
          <PrimaryButton title={busy ? 'Saving…' : 'Save changes'} onPress={() => { void save(); }} disabled={busy || (mode === 'name' ? !name.trim() || name.trim().length > 80 : includeOther && (other.trim().length < 3 || other.trim().length > 150))} style={{ marginTop: responsiveHeight(2) }} />
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.5)', justifyContent: 'flex-end' },
  container: { backgroundColor: '#ffffff', borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 34, maxHeight: '80%', shadowColor: '#000000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.1, shadowRadius: 10, elevation: 5 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: responsiveWidth(5), paddingVertical: responsiveHeight(2), borderBottomWidth: 1, borderBottomColor: '#e0e0e0' },
  title: { fontSize: 16, fontFamily: 'Inter500', color: '#333333' },
  cancel: { fontSize: 14, fontFamily: 'Inter400', color: '#333333', paddingVertical: 8 },
  content: { paddingHorizontal: responsiveWidth(5), paddingBottom: responsiveHeight(3), paddingTop: responsiveHeight(2) },
  label: { fontSize: 16, fontFamily: 'Inter500', color: '#000000', marginVertical: responsiveHeight(2) },
});
