import { useNavigation, CommonActions } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import React, { useEffect, useState, useRef, useCallback } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Animated, Platform } from 'react-native';
import { responsiveFontSize, responsiveHeight, responsiveWidth } from 'react-native-responsive-dimensions';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import AuvraCharacter from '../../components/AuvraCharacter';
import PrimaryButton from '../../components/PrimaryButton';
import sessionService from '../../services/sessionService';
import { auth } from '../../config/firebase';
import { completeSignupSetup, hasSavedSetup, continueWithSavedSetup } from '../../services/signupSetupService';

/** Wait for a real, owned setup acknowledgement; preserve the team's loading design. */
const SignupLoadingScreen = () => {
  const navigation = useNavigation<StackNavigationProp<any>>();
  const [statusMessage, setStatusMessage] = useState('Setting up your account...');
  const [progress, setProgress] = useState(0);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const hasNavigated = useRef(false);
  const mounted = useRef(true);
  const [failed, setFailed] = useState(false);
  const [savedSetupAvailable, setSavedSetupAvailable] = useState(false);

  // Fade in animation
  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 500,
      useNativeDriver: true,
    }).start();

    // Pulse animation for the character
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.05,
          duration: 1000,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();

    return () => pulse.stop();
  }, []);

  const finish = useCallback(async (recovered = false) => {
    if (!mounted.current || hasNavigated.current) return;
    const flow = await AsyncStorage.getItem('post_auth_flow');
    if (!mounted.current) return;
    await AsyncStorage.multiRemove(['fresh_signup_pending_refresh', 'session_link_complete']);
    if (!recovered) await AsyncStorage.setItem('plan_generating_in_background', 'true');
    else await AsyncStorage.removeItem('plan_generating_in_background');
    if (!mounted.current) return;
    hasNavigated.current = true;
    setProgress(100);
    setStatusMessage('Welcome to Auvra! 🎉');
    navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'MainScreenTabs',
      params: { freshSignup: !recovered && flow === 'signup', planGenerating: !recovered } }] }));
  }, [navigation]);

  const runSetup = useCallback(async () => {
    const user = auth.currentUser;
    setFailed(false); setSavedSetupAvailable(false); setProgress(25);
    setStatusMessage('Linking your health setup...');
    try {
      if (!user) throw new Error('Sign in again to continue your setup.');
      const result = await completeSignupSetup(user);
      if (!mounted.current) return;
      if (result.status === 'linked' || result.status === 'recovered') {
        await finish(result.status === 'recovered');
        return;
      }
      setFailed(true);
      setStatusMessage(result.reason === 'missing' || result.reason === 'expired'
        ? 'Your survey needs to be reconnected.' : 'Your setup could not be confirmed.');
      const available = await hasSavedSetup(user).catch(() => false);
      if (mounted.current) setSavedSetupAvailable(available);
    } catch (error) {
      if (mounted.current) {
        setFailed(true);
        setStatusMessage(user ? 'Your setup could not be confirmed. Please try again.' : 'Sign in again to continue your setup.');
      }
    }
  }, [finish]);

  useEffect(() => {
    mounted.current = true;
    void runSetup();
    return () => { mounted.current = false; };
  }, [runSetup]);

  const useSavedSetup = async () => {
    const user = auth.currentUser;
    if (!user) { navigation.navigate('LoginScreen'); return; }
    setFailed(false); setStatusMessage('Checking your saved health setup...');
    try {
      await continueWithSavedSetup(user);
      await finish(true);
    } catch {
      if (mounted.current) { setFailed(true); setStatusMessage('Your saved setup could not be confirmed. Please try again.'); }
    }
  };

  const restartSetup = async () => {
    await sessionService.clearSession();
    if (mounted.current) navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'QuestionScreen' }] }));
  };

  return (
    <LinearGradient
      colors={['#F8F6FF', '#FFF5F8', '#F0F4FF']}
      style={styles.container}
    >
      <Animated.View style={[styles.content, { opacity: fadeAnim }]}>
        {/* Auvra Character */}
        <Animated.View style={[styles.characterContainer, { transform: [{ scale: pulseAnim }] }]}>
          <AuvraCharacter size={responsiveWidth(40)} />
        </Animated.View>

        {/* Status Message */}
        <Text style={styles.statusText}>{statusMessage}</Text>

        {/* Progress Bar */}
        <View style={styles.progressContainer}>
          <View style={styles.progressBackground}>
            <LinearGradient
              colors={['#A29AEA', '#C17EC9']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={[styles.progressFill, { width: `${progress}%` }]}
            />
          </View>
          <Text style={styles.progressText}>{Math.round(progress)}%</Text>
        </View>

        {/* Loading Indicator */}
        {!failed ? <ActivityIndicator size="large" color="#C17EC9" style={styles.loader} /> : <>
          <PrimaryButton title={auth.currentUser ? 'Try again' : 'Sign in'}
            onPress={() => auth.currentUser ? void runSetup() : navigation.navigate('LoginScreen')}
            style={{ width: responsiveWidth(70), marginBottom: responsiveHeight(1.5) }} />
          <PrimaryButton title={savedSetupAvailable ? 'Continue with saved profile' : 'Restart health setup'}
            onPress={() => void (savedSetupAvailable ? useSavedSetup() : restartSetup())}
            style={{ width: responsiveWidth(70) }} />
        </>}

        {/* Sub-message */}
        <Text style={styles.subText}>
          {failed ? savedSetupAvailable ? 'Your account already has saved health answers. You can continue with that profile or retry linking this survey.' : 'Your account is safe. Retry to keep this survey, or restart your health questions on the same account.' : "We're connecting your health answers to your account."}
        </Text>
      </Animated.View>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    alignItems: 'center',
    paddingHorizontal: responsiveWidth(8),
  },
  characterContainer: {
    marginBottom: responsiveHeight(4),
  },
  statusText: {
    fontSize: responsiveFontSize(2.5),
    fontFamily: 'NotoSerif600',
    color: '#333',
    textAlign: 'center',
    marginBottom: responsiveHeight(3),
  },
  progressContainer: {
    width: responsiveWidth(70),
    alignItems: 'center',
    marginBottom: responsiveHeight(3),
  },
  progressBackground: {
    width: '100%',
    height: responsiveHeight(1),
    backgroundColor: 'rgba(162, 154, 234, 0.2)',
    borderRadius: 10,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 10,
  },
  progressText: {
    fontSize: responsiveFontSize(1.5),
    fontFamily: 'Inter500',
    color: '#666',
    marginTop: responsiveHeight(1),
  },
  loader: {
    marginBottom: responsiveHeight(3),
  },
  subText: {
    fontSize: responsiveFontSize(1.7),
    fontFamily: 'Inter400',
    color: '#666',
    textAlign: 'center',
    lineHeight: responsiveFontSize(2.5),
    paddingHorizontal: responsiveWidth(5),
  },
});

export default SignupLoadingScreen;
