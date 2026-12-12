import { Ionicons } from "@expo/vector-icons";
import MaskedView from '@react-native-masked-view/masked-view';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import React, { useState, useCallback, useRef, useEffect } from "react";
import { ActivityIndicator, Alert, Animated, Dimensions, Easing, Image, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { moderateScale, scale, verticalScale } from 'react-native-size-matters';
import { FONT_FAMILIES, useAppFonts } from '../../constants/fonts';
import { rewardService, RewardsStatusResponse } from '../../services/rewardService';
import { preferencesService, AllPreferencesResponse, PreferenceType } from '../../services/preferencesService';
import { personalizationService, ProfileSummaryResponse, DiscoveryPrompt } from '../../services/personalizationService';
import PreferenceModal from '../../components/PreferenceModal';
import BodyMetricsModal from '../../components/BodyMetricsModal';
import CravingsModal from '../../components/CravingsModal';
import ProfileSummaryCard from '../../components/ProfileSummaryCard';
import DiscoveryPromptCard from '../../components/DiscoveryPromptCard';
// StreakAtRiskBanner removed - streak alerts handled via popup in HomeScreen
import StreakMilestoneModal from '../../components/StreakMilestoneModal';
import { shouldCelebrateMilestone, markMilestoneCelebrated } from '../../utils/streakMilestones';

// Constants from Figma design
// Background vector removed - was localhost URL that doesn't work in production
// const MILESTONE_BG_IMAGE = require("../../assets/images/milestone-bg.png");
const BLOOD_REPORT_IMAGE = require("../../assets/images/paywallSlide1Icon.png");

// Responsive dimensions
const { width: screenWidth, height: screenHeight } = Dimensions.get('window');
const isAndroid = Platform.OS === 'android';
const isIOS = Platform.OS === 'ios';

// Responsive scaling using react-native-size-matters
// No need for manual scaling factors


// Gradient Text Component
function GradientText({ children, style }: { children: string; style?: any }) {
  return (
    <MaskedView
      style={{
        flexDirection: 'row',
        height: Math.round(verticalScale(style?.lineHeight || 20)),
        ...(isAndroid && {
          renderToHardwareTextureAndroid: true,
          needsOffscreenAlphaCompositing: true
        } as any)
      }}
      maskElement={
        <Text style={[
          style,
          {
            backgroundColor: 'transparent',
            includeFontPadding: isAndroid ? false : undefined,
            textAlignVertical: isAndroid ? 'center' : undefined,
          }
        ]}>
          {children}
        </Text>
      }
    >
      <LinearGradient
        colors={['#A29AEA', '#C17EC9', '#D482B9', '#E98BAC', '#FDC6D1']}
        locations={[0, 0.3654, 0.571, 0.8336, 1.142]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{
          flex: 1,
          ...(isAndroid && {
            renderToHardwareTextureAndroid: true
          } as any)
        }}
      >
        <Text style={[
          style,
          {
            opacity: 0,
            includeFontPadding: isAndroid ? false : undefined,
            textAlignVertical: isAndroid ? 'center' : undefined,
          }
        ]}>
          {children}
        </Text>
      </LinearGradient>
    </MaskedView>
  );
}

// Progress Gradient Component
function ProgressGradient({ progress }: { progress: number }) {
  // Full gradient colors and their positions
  const fullColors = ['#A29AEA', '#C17EC9', '#D482B9', '#E98BAC', '#FDC6D1'] as const;
  const fullLocations = [0, 0.3, 0.6, 0.8, 1] as const;

  // Calculate which colors to show based on progress
  const progressDecimal = progress / 100;
  const visibleColors: string[] = [];
  const visibleLocations: number[] = [];

  for (let i = 0; i < fullColors.length; i++) {
    if (fullLocations[i] <= progressDecimal) {
      visibleColors.push(fullColors[i]);
      // Normalize locations to 0-1 range for the visible portion
      visibleLocations.push(fullLocations[i] / progressDecimal);
    }
  }

  // Ensure we have at least 2 colors for a gradient
  if (visibleColors.length < 2) {
    visibleColors.push(fullColors[1]);
    visibleLocations.push(1);
  }

  // Ensure locations array is valid (all values between 0 and 1)
  const validLocations = visibleLocations.map(loc => Math.min(Math.max(loc, 0), 1));

  return (
    <LinearGradient
      colors={visibleColors as any}
      locations={validLocations as any}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={[
        styles.progressFill,
        {
          width: `${progress}%`,
          ...(isAndroid && { renderToHardwareTextureAndroid: true })
        }
      ]}
    />
  );
}

const COLORS = {
  white: "#FFFFFF",
  black: "#000000",
  greyMedium: "#6F6F6F",
  greyLight: "#949494",
  warmPurple: "#C17EC9",
  lightBlue: "#E0F6FF",
  lightViolet: "#F3F0FF",
  lightYellow: "#FFFCDE",
  background: "#FFFFFF",
  shadow: "rgba(0, 0, 0, 0.1)",
  shadowDark: "rgba(0, 0, 0, 0.25)",
  shadowPurple: "rgba(193, 126, 201, 0.5)",
  gradPurple: "#A29AEA",
  gradPink: "#FDC6D1",
};


// Types
type RewardState = 'in_progress' | 'available' | 'claimed';

type RewardItem = {
  id: string;
  title: string;
  description: string;
  icon: string;
  backgroundColor: string;
  streak?: string;
  requiredStreakDays: number;
  state: RewardState;
  hasButton?: boolean;
  buttonText?: string;
};

type MilestoneState = 'completed' | 'active' | 'locked';

type Milestone = {
  id: string;
  name: string;
  day: string;
  dayNumber: number;  // For progress calculation
  state: MilestoneState;
};

// Navigation type
type RootStackParamList = {
  HomeScreen: undefined;
  PersonalizeScreen: undefined;
  MainScreenTabs: undefined;
  PaywallScreen: undefined;
  InsightsScreen: undefined;
};

export default function PersonalizeScreen() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const fontsLoaded = useAppFonts();
  const [currentStreakDays, setCurrentStreakDays] = useState(0);
  const [rewardsData, setRewardsData] = useState<RewardsStatusResponse | null>(null);
  const [preferencesData, setPreferencesData] = useState<AllPreferencesResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [claimingRewardId, setClaimingRewardId] = useState<string | null>(null);
  const [showCelebration, setShowCelebration] = useState(false);
  const [celebrationEmoji, setCelebrationEmoji] = useState('🎉');

  // Streak milestone celebration state
  const [milestoneToShow, setMilestoneToShow] = useState<number | null>(null);

  // Animation values for celebration
  const celebrationScale = useRef(new Animated.Value(0)).current;
  const celebrationOpacity = useRef(new Animated.Value(0)).current;

  // Trigger celebration animation - DISABLED per user request
  const triggerCelebration = (emoji: string = '🎉') => {
    // Animation disabled - just do nothing
    return;
  };

  // Modal visibility state
  const [activeModal, setActiveModal] = useState<PreferenceType | null>(null);

  // 2026 Vision - Profile Summary State
  const [profileSummary, setProfileSummary] = useState<ProfileSummaryResponse | null>(null);

  // Load rewards, preferences, and profile summary data when screen is focused
  const loadRewardsData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [rewards, preferences, profile] = await Promise.all([
        rewardService.getRewardsStatus(),
        preferencesService.getAllPreferences().catch(() => null),
        personalizationService.getProfileSummary().catch((err) => {
          console.log('Profile summary not available:', err);
          return null;
        }),
      ]);
      setRewardsData(rewards);
      setCurrentStreakDays(rewards.current_streak);
      if (preferences) setPreferencesData(preferences);
      if (profile) setProfileSummary(profile);

      // Check for streak milestone celebration
      if (rewards.current_streak > 0) {
        const milestone = await shouldCelebrateMilestone(rewards.current_streak);
        if (milestone) {
          setMilestoneToShow(milestone);
        }
      }
    } catch (error) {
      console.error('Error loading rewards:', error);
    } finally {
      setIsLoading(false);
    }
  }, []);


  // Disable back gesture and load data on focus
  useFocusEffect(
    useCallback(() => {
      loadRewardsData();
      navigation.setOptions({
        gestureEnabled: false,
      });

      return () => {
        navigation.setOptions({
          gestureEnabled: false,
        });
      };
    }, [navigation, loadRewardsData])
  );

  const navigateToIndex = () => {
    navigation.navigate('MainScreenTabs');
  };

  // 2026 Vision - Navigate to chat with focus on a specific discovery prompt
  const handleDiscoveryExplore = (prompt: DiscoveryPrompt) => {
    console.log('🔍 [Personalize] Exploring:', prompt.id);
    // Navigate to chatbot with personalise context and focus on this gap
    (navigation as any).navigate('ChatbotScreen', {
      context: 'personalise',
      initialMessage: prompt.question,
      focus: prompt.id,
    });
  };

  // 2026 Vision - Navigate to general personalization chat
  const handleStartPersonalizeChat = () => {
    console.log('💜 [Personalize] Starting general chat');
    (navigation as any).navigate('ChatbotScreen', {
      context: 'personalise',
      initialMessage: 'Help me understand you better',
    });
  };

  // 2026 Vision - Render the new profile summary section
  const renderProfileSection = () => {
    if (!profileSummary) return null;

    return (
      <View style={{ marginTop: verticalScale(8) }}>
        {/* Profile Summary Card */}
        <ProfileSummaryCard
          traits={profileSummary.known_traits}
          profileDensity={profileSummary.profile_density}
          onStartChat={handleStartPersonalizeChat}
          onTraitPress={(trait) => {
            console.log('Trait pressed:', trait.id);
            // Could open edit modal or chat focused on this trait
          }}
        />

        {/* Discovery Prompts Card */}
        {profileSummary.discovery_prompts.length > 0 && (
          <DiscoveryPromptCard
            prompts={profileSummary.discovery_prompts}
            onExplore={handleDiscoveryExplore}
          />
        )}
      </View>
    );
  };


  const Animation = () => {
    if (Platform.OS === "web") {
      const Lottie = require("lottie-react").default;
      return (
        <Lottie
          animationData={require("../../assets/animation/moving-glow-bg.json")}
          loop
          autoPlay
          style={{ ...styles.streakBackgroundAnimation, objectFit: 'cover' }}
        />
      );
    } else {
      const LottieView = require("lottie-react-native").default;
      return (
        <LottieView
          source={require("../../assets/animation/moving-glow-bg.json")}
          autoPlay
          loop
          style={{ ...styles.streakBackgroundAnimation, objectFit: 'cover' }}
        />
      );
    }
  };

  // Handle both claimed and available reward actions
  const handleRewardAction = async (rewardId: string) => {
    // Check if reward is already claimed using rewards state
    const reward = rewardsData?.rewards?.find(r => r.id === rewardId);
    const isClaimed = reward?.state === 'claimed';

    if (isClaimed) {
      // Reward already claimed - navigate directly to feature
      switch (rewardId) {
        case 'symptom_patterns':
          navigation.navigate('InsightsScreen');
          break;
        case 'diet_prefs':
          setActiveModal('diet_preference');
          break;
        case 'food_allergies':
          setActiveModal('food_allergies');
          break;
        case 'cuisine_prefs':
          setActiveModal('cuisine_preference');
          break;
        case 'dine_out':
          setActiveModal('dine_out_frequency');
          break;
        case 'ethnicity':
          setActiveModal('cultural_background');
          break;
        case 'bmi_ratio':
          setActiveModal('body_metrics');
          break;
        case 'cravings_healthy':
          setActiveModal('cravings');
          break;
        default:
          console.log('No action for claimed reward:', rewardId);
      }
    } else {
      // Reward not claimed - claim it first
      await claimReward(rewardId);
    }
  };

  const claimReward = async (rewardId: string) => {
    if (claimingRewardId) return; // Prevent double tap

    setClaimingRewardId(rewardId);
    try {
      const result = await rewardService.claimReward(rewardId);
      if (result.success) {
        // Refresh rewards data
        await loadRewardsData();
        console.log('Reward claimed:', result.title);

        // Trigger celebration animation with reward-specific emoji
        const emojiMap: Record<string, string> = {
          'streak_freeze': '🧊',
          'diet_prefs': '🥗',
          'food_allergies': '🥜',
          'cuisine_prefs': '🍜',
          'dine_out': '🍔',
          'ethnicity': '🌍',
          'bmi_ratio': '📊',
          'cravings_healthy': '🍫',
          'symptom_patterns': '✨',
          'plan_refresh_2x': '🔄',
          'first_improvement': '🏆',
        };
        triggerCelebration(emojiMap[rewardId] || '🎉');

        // Handle different reward types
        switch (rewardId) {
          // ═══════════════════════════════════════════════════════════════
          // PERSONALIZATION REWARDS - Open modal to set preference
          // ═══════════════════════════════════════════════════════════════
          case 'diet_prefs':
            setTimeout(() => setActiveModal('diet_preference'), 500);
            break;
          case 'food_allergies':
            setTimeout(() => setActiveModal('food_allergies'), 500);
            break;
          case 'cuisine_prefs':
            setTimeout(() => setActiveModal('cuisine_preference'), 500);
            break;
          case 'dine_out':
            setTimeout(() => setActiveModal('dine_out_frequency'), 500);
            break;
          case 'ethnicity':
            setTimeout(() => setActiveModal('cultural_background'), 500);
            break;
          case 'bmi_ratio':
            setTimeout(() => setActiveModal('body_metrics'), 500);
            break;
          case 'cravings_healthy':
            setTimeout(() => setActiveModal('cravings'), 500);
            break;

          // ═══════════════════════════════════════════════════════════════
          // SPECIAL REWARDS - Non-modal actions
          // ═══════════════════════════════════════════════════════════════
          case 'streak_freeze':
            // Freeze token is automatically added by backend
            // Show confirmation toast
            console.log('✅ Streak freeze token claimed! You can now protect your streak.');
            break;

          case 'symptom_patterns':
            // Navigate to InsightsScreen to view analytics
            setTimeout(() => {
              navigation.navigate('InsightsScreen');
            }, 500);
            break;

          case 'plan_refresh_2x':
            // Refresh limit is automatically doubled by backend
            console.log('✅ 2x plan refresh unlocked! You can now refresh actions twice per day.');
            break;

          case 'first_improvement':
            // Badge is automatically marked - show celebration
            console.log('🏆 Congratulations! You\'ve unlocked the First Improvement badge!');
            setTimeout(() => {
              Alert.alert(
                '🏆 First Improvement!',
                'Congratulations! You\'ve noticed your first symptom improvement. This badge is now displayed in your profile!',
                [{ text: 'Amazing!', style: 'default' }]
              );
            }, 500);
            break;

          default:
            console.log('Unknown reward:', rewardId);
        }
      }
    } catch (error) {
      console.error('Error claiming reward:', error);
    } finally {
      setClaimingRewardId(null);
    }
  };

  const getRewardState = (item: RewardItem): RewardState => {
    // Use API data if available
    if (rewardsData) {
      // Frontend IDs now match backend IDs directly - no mapping needed
      const apiReward = rewardsData.rewards.find(r => r.id === item.id);
      if (apiReward) {
        if (apiReward.state === 'claimed') return 'claimed';
        if (apiReward.state === 'available') return 'available';
        return 'in_progress';
      }
    }
    // Fallback to local calculation
    if (currentStreakDays >= item.requiredStreakDays) return 'available';
    return 'in_progress';
  };

  // Dynamic reward organization based on current state
  // ═══════════════════════════════════════════════════════════════════════════════
  // REWARDS CONFIG - Must match backend REWARDS_CONFIG exactly
  // Source of truth: /app/services/streak_service.py
  // ═══════════════════════════════════════════════════════════════════════════════
  const getAllRewards = (): RewardItem[] => {
    return [
      // SEED REWARDS (days 1-15)
      {
        id: "streak_freeze",  // Backend ID
        title: "Streak freeze",
        description: "Protect your streak when you miss a day",
        icon: "🧊",
        backgroundColor: COLORS.lightBlue,
        streak: "3 day streak",
        requiredStreakDays: 3,
        state: 'in_progress',
      },
      {
        id: "diet_prefs",
        title: "Diet preferences",
        description: "Personalize recommendations to your diet",
        icon: "🥗",
        backgroundColor: COLORS.lightViolet,
        streak: "7 day streak",
        requiredStreakDays: 7,
        state: 'in_progress',
      },
      {
        id: "food_allergies",
        title: "Food Allergies",
        description: "Skip foods that don't work for your body",
        icon: "🥜",
        backgroundColor: COLORS.lightViolet,
        streak: "8 day streak",
        requiredStreakDays: 8,
        state: 'in_progress',
      },
      {
        id: "cuisine_prefs",
        title: "Cuisine preferences",
        description: "The plan adapts to your favorite cuisines",
        icon: "🥘",
        backgroundColor: COLORS.lightViolet,
        streak: "12 day streak",
        requiredStreakDays: 12,
        state: 'in_progress',
      },
      {
        id: "symptom_patterns",
        title: "Symptom patterns unlocked",
        description: "Understand your bodily trends",
        icon: "✨",
        backgroundColor: COLORS.lightYellow,
        streak: "14 day streak",
        requiredStreakDays: 14,
        state: 'in_progress',
      },
      {
        id: "dine_out",
        title: "Dine out habits",
        description: "Healthier alternatives to your fav orders",
        icon: "🍔",
        backgroundColor: COLORS.lightViolet,
        streak: "14 day streak",
        requiredStreakDays: 14,
        state: 'in_progress',
      },
      // RISE REWARDS (days 16+)
      {
        id: "plan_refresh_2x",
        title: "2x plan refresh",
        description: "Double your daily action refreshes",
        icon: "🔄",
        backgroundColor: COLORS.lightBlue,
        streak: "16 day streak",
        requiredStreakDays: 16,
        state: 'in_progress',
      },
      {
        id: "ethnicity",
        title: "Cultural preferences",
        description: "Tailor the plan to your traditions & lifestyle",
        icon: "🌏",
        backgroundColor: COLORS.lightViolet,
        streak: "18 day streak",
        requiredStreakDays: 18,
        state: 'in_progress',
      },
      {
        id: "bmi_ratio",
        title: "Body metrics",
        description: "Adjust actions to your body's unique profile",
        icon: "⚖️",
        backgroundColor: COLORS.lightViolet,
        streak: "18 day streak",
        requiredStreakDays: 18,
        state: 'in_progress',
      },
      {
        id: "cravings_healthy",
        title: "Cravings made healthy",
        description: "Get healthy alternatives for your cravings",
        icon: "🥮",
        backgroundColor: COLORS.lightViolet,
        streak: "18 day streak",
        requiredStreakDays: 18,
        state: 'in_progress',
      },
      {
        id: "first_improvement",
        title: "First signs of improvement",
        description: "You'll start to feel relief for top concerns",
        icon: "🏆",
        backgroundColor: COLORS.lightYellow,
        streak: "21 day streak",
        requiredStreakDays: 21,
        state: 'in_progress',
      },
    ];
  };

  // Dynamically filter rewards based on their current state
  const seedRewards = getAllRewards().filter(item => {
    const state = getRewardState(item);
    return state === 'claimed' || state === 'available';
  }).map(item => {
    const state = getRewardState(item);

    // Define button config for both available AND claimed states
    const getButtonConfig = (rewardId: string, rewardState: string) => {
      switch (rewardId) {
        case 'streak_freeze':
          return rewardState === 'claimed'
            ? { buttonText: "", buttonStyle: 'collected' as const, hasButton: false }
            : { buttonText: "Claim", buttonStyle: 'action' as const, hasButton: true };
        case 'plan_refresh_2x':
          return rewardState === 'claimed'
            ? { buttonText: "", buttonStyle: 'collected' as const, hasButton: false }
            : { buttonText: "Claim", buttonStyle: 'action' as const, hasButton: true };
        case 'symptom_patterns':
          // When unlocked, just show checkmark - no View Insights button (effect is in Insights screen)
          return rewardState === 'claimed'
            ? { buttonText: "", buttonStyle: 'collected' as const, hasButton: false }
            : { buttonText: "Claim", buttonStyle: 'action' as const, hasButton: true };
        case 'first_improvement':
          return rewardState === 'claimed'
            ? { buttonText: "", buttonStyle: 'collected' as const, hasButton: false }
            : { buttonText: "Claim", buttonStyle: 'action' as const, hasButton: true };
        default:
          // All preference rewards - show "Edit" when claimed, "Personalize now" when available
          if (rewardState === 'claimed') {
            return { buttonText: "Edit ✏️", buttonStyle: 'action' as const, hasButton: true };
          }
          return { buttonText: "Personalize now", buttonStyle: 'action' as const, hasButton: true };
      }
    };

    const config = getButtonConfig(item.id, state);
    return {
      ...item,
      hasButton: config.hasButton,
      buttonText: config.buttonText,
      buttonStyle: config.buttonStyle
    };
  });

  const growRewards = getAllRewards().filter(item => {
    const state = getRewardState(item);
    return state === 'in_progress' && item.requiredStreakDays < 16;
  });

  const riseRewards = getAllRewards().filter(item => {
    // Rise rewards are those with higher streak requirements (16+ days) and in progress
    const state = getRewardState(item);
    return state === 'in_progress' && item.requiredStreakDays >= 16;
  });

  if (!fontsLoaded) {
    return null; // or a loading component
  }

  // Dynamic milestones based on current streak - 3 states: completed, active, locked
  const getMilestoneState = (dayThreshold: number, nextThreshold?: number): MilestoneState => {
    if (nextThreshold) {
      // Has a next threshold - check if we've passed this range
      if (currentStreakDays >= nextThreshold) {
        return 'completed';  // Past this milestone entirely
      } else if (currentStreakDays >= dayThreshold) {
        return 'active';     // Currently in this milestone range
      }
      return 'locked';       // Haven't reached this milestone yet
    } else {
      // No next threshold - this is the last milestone
      if (currentStreakDays >= dayThreshold) {
        return 'active';     // Reached the final milestone
      }
      return 'locked';
    }
  };

  const milestones: Milestone[] = [
    { id: "1", name: "Seed", day: "Day 7", dayNumber: 7, state: getMilestoneState(7, 30) },
    { id: "2", name: "Grow", day: "Day 30", dayNumber: 30, state: getMilestoneState(30, 60) },
    { id: "3", name: "Rise", day: "Day 60", dayNumber: 60, state: getMilestoneState(60, 180) },
    { id: "4", name: "Peak", day: "Day 180", dayNumber: 180, state: getMilestoneState(180, 270) },
    { id: "5", name: "Glow", day: "Day 270", dayNumber: 270, state: getMilestoneState(270) },
  ];

  const renderLabsSection = () => (

    <LinearGradient
      colors={[
        'rgba(162, 154, 234, 0.5)',
        'rgba(193, 126, 201, 0.5)',
        'rgba(212, 130, 185, 0.5)',
        'rgba(233, 139, 172, 0.5)',
        'rgba(253, 198, 209, 0.5)'
      ]}
      locations={[0.1479, 0.3858, 0.5196, 0.6906, 0.8913]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        styles.labsSection,
        isAndroid ? { renderToHardwareTextureAndroid: true } as any : undefined
      ]}
    >
      <View style={styles.labsHeader}>
        <TouchableOpacity style={styles.backButton} onPress={navigateToIndex}>
          <Ionicons name="chevron-back" size={24} color={COLORS.black} />
        </TouchableOpacity>
        <Text style={styles.labsTitleAligned}>Personalize</Text>
      </View>

      <View style={styles.labsContent}>
        <View style={styles.labsCard}>
          <View style={styles.labsIconContainer}>
            <View style={styles.labsIcon}>
              <Image
                source={BLOOD_REPORT_IMAGE}
                style={styles.bloodReportIcon}
                resizeMode="contain"
              />
            </View>
            <View style={[styles.labsTag, { top: scale(0), left: scale(0) }]}>
              <Text style={styles.labsTagText}>DHEA</Text>
            </View>
            <View style={[styles.labsTag, { top: scale(64), left: scale(10) }]}>
              <Text style={styles.labsTagText}>TSH</Text>
            </View>
            <View style={[styles.labsTag, { top: scale(18), left: scale(70) }]}>
              <Text style={styles.labsTagText}>T3</Text>
            </View>
          </View>
          <View style={styles.labsTextContainer}>
            <Text style={styles.labsTitleText}>
              Your lab reports, in one place
            </Text>
            <Text style={styles.labsDescriptionText}>
              Lab report uploads are not available in this version yet.
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.uploadButtonContainer}>
        <TouchableOpacity style={styles.uploadButton} accessibilityRole="button" accessibilityLabel="Lab report availability" onPress={() => Alert.alert('Lab reports', 'Uploading and reviewing lab reports is not available yet. You can continue personalizing your routine with your saved preferences and check-ins.')}>
          <View style={styles.uploadButtonContent}>
            <Text style={styles.uploadButtonText}>About lab reports </Text>
            <Ionicons name="information-circle-outline" size={18} color={COLORS.black} />
          </View>
        </TouchableOpacity>
      </View>
    </LinearGradient>
  );

  const renderStreakSection = () => (
    <>
      {/* <ImageBackground
        source={MILESTONE_BG_IMAGE}
        style={styles.streakSection}
        resizeMode="contain"
      > */}

      {/* Background Animation instead of Image */}
      {/* <Animation /> */}

      {/* Gradient overlay */}
      <View style={styles.streakSection}>
        <Animation />
        <LinearGradient
          colors={['rgba(255, 255, 255, 0)', 'rgba(221, 194, 233, 0.6)']}
          locations={[0, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.streakGradientOverlay}
        />

        <View style={styles.streakContent}>
          <Text style={styles.streakTitle}>🎁 Milestones & Rewards 🎁</Text>

          <View style={styles.streakNumberContainer}>
            <View style={styles.streakNumberGradient}>
              <MaskedView
                maskElement={
                  <Text style={[
                    styles.streakNumber,
                    {
                      backgroundColor: "transparent",
                      includeFontPadding: isAndroid ? false : undefined,
                      textAlignVertical: isAndroid ? 'center' : undefined,
                    }
                  ]}>
                    {currentStreakDays}
                  </Text>
                }
                style={[
                  {
                    height: Math.round(styles.streakNumber.lineHeight || 100),
                    ...(isAndroid && {
                      renderToHardwareTextureAndroid: true,
                      needsOffscreenAlphaCompositing: true
                    } as any)
                  }
                ]}
              >
                <LinearGradient
                  colors={[COLORS.gradPurple, COLORS.gradPink]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={{
                    flex: 1,
                    ...(isAndroid && {
                      renderToHardwareTextureAndroid: true
                    } as any)
                  }}
                >
                  <Text style={[
                    styles.streakNumber,
                    {
                      opacity: 0,
                      includeFontPadding: isAndroid ? false : undefined,
                      textAlignVertical: isAndroid ? 'center' : undefined,
                    }
                  ]}>
                    {currentStreakDays}
                  </Text>
                </LinearGradient>
              </MaskedView>
            </View>
            <Text style={styles.streakLabel}>day streak</Text>
            <View style={styles.streakTextContainer}>
              <View style={styles.top20Badge}>
                <Text style={styles.top20Text}>Your routine grows with you</Text>
              </View>
            </View>
          </View>
        </View>
      </View>
      {/* </ImageBackground> */}
      <View style={styles.milestonesContainer}>
        <View style={styles.milestonesProgress}>
          {/* Background decorative vectors */}
          <View style={styles.milestoneVector1} />
          <View style={styles.milestoneVector2} />

          {/* Progress line - gray background */}
          <View style={styles.progressLine} />

          {/* Active progress line - dynamic width based on streak */}
          {(() => {
            // Calculate progress percentage across all milestones
            // Milestones are at positions: Day 7, 30, 60, 180, 270 
            // Line should extend TO the center of the current milestone dot
            // 5 dots evenly spaced = each dot at 0%, 25%, 50%, 75%, 100%
            let progressPercent = 0;

            // When reaching a milestone, line should reach TO that milestone's center
            if (currentStreakDays >= 270) {
              progressPercent = 100;  // Reaches Glow
            } else if (currentStreakDays >= 180) {
              // At Peak (180) - line reaches 75% (Peak position), then progresses toward Glow
              progressPercent = 75 + ((currentStreakDays - 180) / (270 - 180)) * 25;
            } else if (currentStreakDays >= 60) {
              // At Rise (60) - line reaches 50% (Rise position), then progresses toward Peak
              progressPercent = 50 + ((currentStreakDays - 60) / (180 - 60)) * 25;
            } else if (currentStreakDays >= 30) {
              // At Grow (30) - line reaches 25% (Grow position), then progresses toward Rise
              // FIXED: When exactly at 30, show 25% (at Grow dot center)
              progressPercent = 25 + ((currentStreakDays - 30) / (60 - 30)) * 25;
            } else if (currentStreakDays >= 7) {
              // At Seed (7) - line starts at 0% (Seed position), then progresses toward Grow
              // FIXED: progress from Seed (0%) toward Grow (25%)
              progressPercent = 0 + ((currentStreakDays - 7) / (30 - 7)) * 25;
            } else if (currentStreakDays >= 1) {
              // Before Seed - no progress shown
              progressPercent = 0;
            }

            // Clamp to valid range
            progressPercent = Math.max(0, Math.min(100, progressPercent));

            return (
              <View style={styles.progressLineContainer}>
                <LinearGradient
                  colors={['#A29AEA', '#C17EC9', '#D482B9']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[
                    styles.progressLineActive,
                    { width: `${progressPercent}%` }
                  ]}
                />
              </View>
            );
          })()}

          {milestones.map((milestone, index) => {
            const isCompleted = milestone.state === 'completed';
            const isActive = milestone.state === 'active';
            const dotColor = isCompleted || isActive ? COLORS.warmPurple : '#D9D9D9';
            const textColor = isCompleted || isActive ? COLORS.warmPurple : COLORS.greyLight;
            // Active milestone gets larger dot
            const dotSize = isActive ? 16 : 12;

            return (
              <View key={milestone.id} style={styles.milestoneItem}>
                <View style={[
                  styles.milestoneDot,
                  {
                    backgroundColor: dotColor,
                    width: scale(dotSize),
                    height: scale(dotSize),
                    borderRadius: scale(dotSize / 2),
                  }
                ]} />
                <View style={styles.milestoneTextContainer}>
                  <Text style={[
                    styles.milestoneName,
                    {
                      color: textColor,
                      fontFamily: isActive ? 'Inter600' : 'Inter400',
                    }
                  ]}>
                    {milestone.name}
                  </Text>
                  <Text style={[
                    styles.milestoneDay,
                    { color: textColor }
                  ]}>
                    {milestone.day}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      </View>
    </>
  );

  const renderRewardItem = (item: RewardItem) => {
    const currentState = getRewardState(item);
    const isInProgress = currentState === 'in_progress';
    const isClaimed = currentState === 'claimed';
    const isAvailable = currentState === 'available';

    return (
      <View key={item.id} style={styles.rewardItem}>
        <View style={[
          styles.rewardIconContainer,
          { backgroundColor: item.backgroundColor }
        ]}>
          <Text style={styles.rewardIcon}>{item.icon}</Text>
        </View>
        <View style={styles.rewardContent}>
          <View style={styles.rewardHeader}>
            <Text style={styles.rewardTitle}>{item.title}</Text>
            {isClaimed && (
              <Ionicons name="checkmark-circle" size={16} color={COLORS.warmPurple} />
            )}
          </View>
          {item.description && item.description.trim() && isInProgress && (
            <Text style={styles.rewardDescription}>
              {item.description}
            </Text>
          )}
          {(isAvailable || isClaimed) && item.hasButton && (
            <LinearGradient
              colors={['#A29AEA', '#C17EC9', '#D482B9', '#E98BAC', '#FDC6D1']}
              locations={[0, 0.4, 0.6, 0.9, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={[
                styles.personalizeButtonGradient,
                isAndroid ? { renderToHardwareTextureAndroid: true } as any : undefined
              ]}
            >
              <TouchableOpacity
                style={styles.personalizeButton}
                onPress={() => handleRewardAction(item.id)}
                activeOpacity={0.7}
              >
                <MaskedView
                  maskElement={
                    <Text style={[
                      styles.personalizeButtonText,
                      {
                        backgroundColor: "transparent",
                        includeFontPadding: isAndroid ? false : undefined,
                        textAlignVertical: isAndroid ? 'center' : undefined,
                      }
                    ]}>
                      {item.buttonText}
                    </Text>
                  }
                  style={[
                    {
                      height: Math.round(styles.personalizeButtonText.lineHeight || 22),
                      ...(isAndroid && {
                        renderToHardwareTextureAndroid: true,
                        needsOffscreenAlphaCompositing: true
                      } as any)
                    }
                  ]}
                >
                  <LinearGradient
                    colors={['#A29AEA', '#C17EC9', '#D482B9', '#E98BAC', '#FDC6D1']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={{
                      flex: 1,
                      ...(isAndroid && {
                        renderToHardwareTextureAndroid: true
                      } as any)
                    }}
                  >
                    <Text style={[
                      styles.personalizeButtonText,
                      {
                        opacity: 0,
                        includeFontPadding: isAndroid ? false : undefined,
                        textAlignVertical: isAndroid ? 'center' : undefined,
                      }
                    ]}>
                      {item.buttonText}
                    </Text>
                  </LinearGradient>
                </MaskedView>
              </TouchableOpacity>
            </LinearGradient>
          )}
          {item.streak && !isAvailable && !isClaimed && (
            <View style={styles.rewardFooter}>
              <View style={styles.progressBar}>
                <ProgressGradient progress={
                  isInProgress
                    ? Math.min((currentStreakDays / item.requiredStreakDays) * 100, 100)
                    : 70
                } />
              </View>
              <Text style={[styles.streakText, isInProgress && styles.streakTextInProgress]}>{item.streak}</Text>
            </View>
          )}
        </View>
      </View>
    );
  };

  const renderDivider = (text: string) => (
    <View style={styles.dividerContainer}>
      <View style={styles.dividerLine} />
      <Text style={styles.dividerText}>{text}</Text>
      <View style={styles.dividerLine} />
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={isAndroid ? [] : []}>
      {/* Celebration Overlay */}
      {showCelebration && (
        <Animated.View
          style={[
            styles.celebrationOverlay,
            {
              opacity: celebrationOpacity,
              transform: [{ scale: celebrationScale }],
            }
          ]}
          pointerEvents="none"
        >
          <Text style={styles.celebrationEmoji}>{celebrationEmoji}</Text>
        </Animated.View>
      )}
      <StatusBar style="dark" backgroundColor={isAndroid ? COLORS.background : COLORS.background} />
      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        bounces={isIOS}
        overScrollMode={isAndroid ? "never" : "auto"}
      >
        {renderLabsSection()}
        {renderStreakSection()}

        {/* Your Preferences & Tokens Section */}

        {(rewardsData || preferencesData) && (
          <View style={styles.preferencesSection}>
            <Text style={styles.preferencesSectionTitle}>Your Status</Text>

            {/* Freeze Tokens with Use Button - ALWAYS SHOW */}
            <View style={styles.preferenceItem}>
              <Text style={styles.preferenceLabel}>🧊 Streak Freeze</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Text style={styles.preferenceValue}>{rewardsData?.freeze_count ?? 0}</Text>
                {(rewardsData?.freeze_count ?? 0) > 0 ? (
                  <>
                    {/* Priority 1: Save streak if at risk (missed days) */}
                    {rewardsData?.streak_at_risk && rewardsData?.can_freeze && (rewardsData?.missed_days_count ?? 0) > 0 ? (
                      <TouchableOpacity
                        style={{
                          backgroundColor: '#F39C12',
                          paddingHorizontal: 12,
                          paddingVertical: 6,
                          borderRadius: 12,
                        }}
                        onPress={() => {
                          const missedDays = rewardsData?.missed_days_count ?? 1;
                          const freezesNeeded = rewardsData?.freezes_needed ?? missedDays;
                          const dayText = missedDays === 1 ? 'day' : 'days';
                          Alert.alert(
                            '⚠️ Save Your Streak!',
                            `You missed ${missedDays} ${dayText}. Use ${freezesNeeded} freeze token${freezesNeeded > 1 ? 's' : ''} to save your streak?`,
                            [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: `Save Streak (${freezesNeeded} 🧊)`,
                                onPress: async () => {
                                  try {
                                    const result = await rewardService.useFreezeReactive();
                                    if (result.success) {
                                      Alert.alert('✅ Streak Saved!', result.message || 'Your streak is protected!');
                                      loadRewardsData();
                                    } else {
                                      Alert.alert('Error', result.error || 'Could not save streak');
                                    }
                                  } catch (error) {
                                    Alert.alert('Error', 'Failed to save streak');
                                  }
                                }
                              }
                            ]
                          );
                        }}
                      >
                        <Text style={{ color: '#fff', fontFamily: 'Inter600', fontSize: 12 }}>Save Streak</Text>
                      </TouchableOpacity>
                    ) : !rewardsData?.today_frozen ? (
                      /* Priority 2: Proactive freeze for today */
                      <TouchableOpacity
                        style={{
                          backgroundColor: COLORS.warmPurple,
                          paddingHorizontal: 12,
                          paddingVertical: 6,
                          borderRadius: 12,
                        }}
                        onPress={() => {
                          Alert.alert(
                            '❄️ Use Streak Freeze?',
                            'This will protect your streak for today. You won\'t need to complete any actions.',
                            [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: 'Use Freeze',
                                onPress: async () => {
                                  try {
                                    const result = await rewardService.useFreezeProactive();
                                    if (result.success) {
                                      Alert.alert('✅ Frozen!', result.message || 'Streak protected for today!');
                                      loadRewardsData();
                                    } else {
                                      Alert.alert('Error', result.error || 'Could not use freeze');
                                    }
                                  } catch (error) {
                                    Alert.alert('Error', 'Failed to use freeze');
                                  }
                                }
                              }
                            ]
                          );
                        }}
                      >
                        <Text style={{ color: '#fff', fontFamily: 'Inter600', fontSize: 12 }}>Use Today</Text>
                      </TouchableOpacity>
                    ) : (
                      <Text style={{ color: '#22c55e', fontFamily: 'Inter600', fontSize: 12 }}>❄️ Frozen</Text>
                    )}
                  </>
                ) : (
                  <Text style={{ color: '#9ca3af', fontSize: 11 }}>Earn at Day 3</Text>
                )}
              </View>
            </View>

            {/* Refresh Status */}
            {rewardsData?.refresh_status && (
              <View style={styles.preferenceItem}>
                <Text style={styles.preferenceLabel}>🔄 Daily Refreshes</Text>
                <Text style={styles.preferenceValue}>
                  {rewardsData.refresh_status.remaining}/{rewardsData.refresh_status.limit}
                </Text>
              </View>
            )}

            {/* Set Preferences */}
            {preferencesData?.preferences?.diet_preference && (
              <TouchableOpacity
                style={styles.preferenceItem}
                onPress={() => setActiveModal('diet_preference')}
              >
                <Text style={styles.preferenceLabel}>🥗 Diet</Text>
                <Text style={styles.preferenceValue}>{preferencesData.preferences.diet_preference}</Text>
              </TouchableOpacity>
            )}

            {preferencesData?.preferences?.food_allergies && preferencesData.preferences.food_allergies.length > 0 && (
              <TouchableOpacity
                style={styles.preferenceItem}
                onPress={() => setActiveModal('food_allergies')}
              >
                <Text style={styles.preferenceLabel}>🚫 Allergies</Text>
                <Text style={styles.preferenceValue}>{preferencesData.preferences.food_allergies.join(', ')}</Text>
              </TouchableOpacity>
            )}

            {preferencesData?.preferences?.cuisine_preference && preferencesData.preferences.cuisine_preference.length > 0 && (
              <TouchableOpacity
                style={styles.preferenceItem}
                onPress={() => setActiveModal('cuisine_preference')}
              >
                <Text style={styles.preferenceLabel}>🍽️ Cuisines</Text>
                <Text style={styles.preferenceValue}>{preferencesData.preferences.cuisine_preference.join(', ')}</Text>
              </TouchableOpacity>
            )}

            {preferencesData?.preferences?.cultural_background && (
              <TouchableOpacity
                style={styles.preferenceItem}
                onPress={() => setActiveModal('cultural_background')}
              >
                <Text style={styles.preferenceLabel}>🌍 Background</Text>
                <Text style={styles.preferenceValue}>{preferencesData.preferences.cultural_background}</Text>
              </TouchableOpacity>
            )}

            {preferencesData?.preferences?.dine_out_frequency && (
              <TouchableOpacity
                style={styles.preferenceItem}
                onPress={() => setActiveModal('dine_out_frequency')}
              >
                <Text style={styles.preferenceLabel}>🍴 Dining Out</Text>
                <Text style={styles.preferenceValue}>{preferencesData.preferences.dine_out_frequency}</Text>
              </TouchableOpacity>
            )}

            {preferencesData?.preferences?.body_metrics?.bmi && (
              <TouchableOpacity
                style={styles.preferenceItem}
                onPress={() => setActiveModal('body_metrics')}
              >
                <Text style={styles.preferenceLabel}>📊 BMI</Text>
                <Text style={styles.preferenceValue}>{preferencesData.preferences.body_metrics.bmi.toFixed(1)}</Text>
              </TouchableOpacity>
            )}

            {preferencesData?.preferences?.cravings && preferencesData.preferences.cravings.length > 0 && (
              <TouchableOpacity
                style={styles.preferenceItem}
                onPress={() => setActiveModal('cravings')}
              >
                <Text style={styles.preferenceLabel}>🍫 Cravings</Text>
                <Text style={styles.preferenceValue}>{preferencesData.preferences.cravings.join(', ')}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        <View style={styles.rewardsContainer}>
          {/* Only show if there are available/claimed rewards */}
          {seedRewards.length > 0 && (
            <>
              {renderDivider("Seed Rewards")}
              <View style={styles.rewardsList}>
                {seedRewards.map(renderRewardItem)}
              </View>
            </>
          )}

          {/* Upcoming - Early Rewards (days 1-15) */}
          {growRewards.length > 0 && (
            <>
              {renderDivider("Grow Rewards")}
              <View style={styles.rewardsList}>
                {growRewards.map(renderRewardItem)}
              </View>
            </>
          )}

          {/* Premium - Later Rewards (days 16+) */}
          {riseRewards.length > 0 && (
            <>
              {renderDivider("Rise Rewards")}
              <View style={styles.rewardsList}>
                {riseRewards.map(renderRewardItem)}
              </View>
            </>
          )}
        </View>
      </ScrollView>

      {/* Preference Modals */}
      <PreferenceModal
        visible={activeModal === 'diet_preference'}
        onClose={() => setActiveModal(null)}
        onSaved={loadRewardsData}
        preferenceType="diet_preference"
        title="🥗 Diet Preference"
        subtitle="We'll personalize your food recommendations"
        options={preferencesData?.preference_options?.diet_preference || []}
        currentValue={preferencesData?.preferences?.diet_preference}
        isMultiSelect={false}
      />

      <PreferenceModal
        visible={activeModal === 'food_allergies'}
        onClose={() => setActiveModal(null)}
        onSaved={loadRewardsData}
        preferenceType="food_allergies"
        title="🥜 Food Allergies"
        subtitle="We'll never recommend these foods"
        options={preferencesData?.preference_options?.food_allergies || []}
        currentValue={preferencesData?.preferences?.food_allergies}
        isMultiSelect={true}
      />

      <PreferenceModal
        visible={activeModal === 'cuisine_preference'}
        onClose={() => setActiveModal(null)}
        onSaved={loadRewardsData}
        preferenceType="cuisine_preference"
        title="🥘 Cuisine Preferences"
        subtitle="Select your favorite cuisines"
        options={preferencesData?.preference_options?.cuisine_preference || []}
        currentValue={preferencesData?.preferences?.cuisine_preference}
        isMultiSelect={true}
      />

      <PreferenceModal
        visible={activeModal === 'dine_out_frequency'}
        onClose={() => setActiveModal(null)}
        onSaved={loadRewardsData}
        preferenceType="dine_out_frequency"
        title="🍔 Dining Out Frequency"
        subtitle="How often do you eat out?"
        options={preferencesData?.preference_options?.dine_out_frequency || []}
        currentValue={preferencesData?.preferences?.dine_out_frequency}
        isMultiSelect={false}
      />

      <PreferenceModal
        visible={activeModal === 'cultural_background'}
        onClose={() => setActiveModal(null)}
        onSaved={loadRewardsData}
        preferenceType="cultural_background"
        title="🌏 Cultural Background"
        subtitle="For culturally appropriate recommendations"
        options={preferencesData?.preference_options?.cultural_background || []}
        currentValue={preferencesData?.preferences?.cultural_background}
        isMultiSelect={false}
      />

      <BodyMetricsModal
        visible={activeModal === 'body_metrics'}
        onClose={() => setActiveModal(null)}
        onSaved={loadRewardsData}
        currentMetrics={preferencesData?.preferences?.body_metrics}
      />

      <CravingsModal
        visible={activeModal === 'cravings'}
        onClose={() => setActiveModal(null)}
        onSaved={loadRewardsData}
        currentCravings={preferencesData?.preferences?.cravings}
      />

      {/* Streak Milestone Celebration Modal */}
      <StreakMilestoneModal
        visible={milestoneToShow !== null}
        milestone={milestoneToShow || 7}
        onClose={async () => {
          if (milestoneToShow) {
            await markMilestoneCelebrated(milestoneToShow);
          }
          setMilestoneToShow(null);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: isAndroid ? verticalScale(20) : 0,
  },
  labsSection: {
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    paddingTop: isAndroid ? verticalScale(25) : verticalScale(30),
    paddingHorizontal: scale(20), // Responsive horizontal padding
    paddingBottom: verticalScale(20),
    position: 'relative',
    overflow: 'hidden',
    minHeight: isAndroid ? 200 : undefined,
  },

  labsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    // marginBottom: isAndroid ? verticalScale(25) : verticalScale(30),
    zIndex: 1,
    paddingTop: verticalScale(20)
  },
  labsTitleAligned: {
    fontSize: moderateScale(14, 1.5),
    fontFamily: 'NotoSerif400',
    color: COLORS.black,
    lineHeight: moderateScale(21, 1.5),
    position: 'absolute',
    left: scale(126), // Responsive positioning
    top: verticalScale(28),
    includeFontPadding: isAndroid ? false : undefined,
    textAlignVertical: isAndroid ? 'center' : undefined,
  },
  backButton: {
    width: scale(36),
    height: scale(36),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    minWidth: scale(44), // Minimum touch target for accessibility
    minHeight: scale(44),
  },
  labsTitle: {
    fontSize: moderateScale(14, 1.5),
    fontFamily: 'NotoSerif400',
    color: COLORS.black,
    lineHeight: moderateScale(21, 1.5),
    letterSpacing: 0,
    textAlign: 'center',
  },
  placeholder: {
    width: scale(36),
  },
  labsContent: {
    paddingTop: verticalScale(8),
    zIndex: 1,
  },
  labsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scale(16),
  },
  labsIconContainer: {
    width: scale(110),
    height: verticalScale(77),
    position: 'relative',
  },
  labsIcon: {
    width: scale(80),
    height: scale(80),
    backgroundColor: COLORS.white,
    borderRadius: scale(97),
    alignItems: 'center',
    justifyContent: 'center',
    ...(isAndroid && {
      elevation: 2,
      shadowColor: COLORS.shadow,
      shadowOffset: { width: 0, height: verticalScale(1) },
      shadowOpacity: 0.1,
      shadowRadius: 2,
    }),
  },
  bloodReportIcon: {
    width: scale(80),
    height: scale(80),
  },
  labsTag: {
    position: 'absolute',
    backgroundColor: COLORS.white,
    paddingHorizontal: scale(8),
    paddingVertical: moderateScale(3),
    borderRadius: scale(40),
    shadowColor: COLORS.shadowDark,
    shadowOffset: { width: 0, height: verticalScale(3) },
    shadowOpacity: 0.45,
    shadowRadius: 3,
    ...(isAndroid && {
      elevation: 3,
    }),
  },
  labsTagText: {
    fontSize: moderateScale(10, 1.5),
    color: COLORS.warmPurple,
    fontFamily: FONT_FAMILIES['Inter-Regular'],
    includeFontPadding: isAndroid ? false : undefined,
    textAlignVertical: isAndroid ? 'center' : undefined,
  },
  labsTextContainer: {
    flex: 1,
    gap: scale(8),
  },
  labsTitleText: {
    fontSize: moderateScale(14, 1.5),
    fontFamily: 'NotoSerif400',
    color: COLORS.black,
    lineHeight: moderateScale(21, 1.5),
    includeFontPadding: isAndroid ? false : undefined,
    textAlignVertical: isAndroid ? 'center' : undefined,
  },
  labsDescriptionText: {
    fontSize: moderateScale(12, 1.5),
    color: COLORS.greyMedium,
    fontFamily: FONT_FAMILIES['Inter-Regular'],
    lineHeight: moderateScale(15, 1.5),
    includeFontPadding: isAndroid ? false : undefined,
    textAlignVertical: isAndroid ? 'center' : undefined,
  },
  uploadButtonContainer: {
    paddingHorizontal: scale(0),
    zIndex: 1,
    marginTop: verticalScale(20),
    // marginBottom: verticalScale(15),

  },
  uploadButton: {
    backgroundColor: COLORS.white,
    borderRadius: scale(100),
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: verticalScale(4) },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: isAndroid ? 5 : 0,
    borderWidth: 0,
    // minHeight: verticalScale(48),
  },
  uploadButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: moderateScale(15),
    paddingHorizontal: scale(35),
    gap: moderateScale(3),
    // height: verticalScale(48),
    // minHeight: verticalScale(48),
  },
  uploadButtonText: {
    fontSize: moderateScale(14, 1.5),
    fontFamily: FONT_FAMILIES['Inter-Medium'],
    color: COLORS.black,
    letterSpacing: 0,
    includeFontPadding: isAndroid ? false : undefined,
    textAlignVertical: isAndroid ? 'center' : undefined,
  },
  streakSection: {
    // marginBottom: verticalScale(20),
    // gap: verticalScale(30),
    // position: 'relative',
    // overflow: 'hidden',
    backgroundColor: COLORS.white,
    // minHeight: isAndroid ? 300 : undefined,
    // width: '100%',
    // position: "relative",
    flex: 1,
    overflow: "hidden",
    // backgroundColor: 'transparent',
    // backgroundColor: COLORS.white,
    // width: "100%",       // ✅ ensure parent covers the whole screen width
    // minHeight: isAndroid ? 300 : undefined,


  },
  streakBackgroundAnimation: {
    position: "absolute",
    top: -screenHeight * 0.13,      // 10% of screen height above
    left: -screenWidth * 0.2,
    width: screenWidth * 1.4, // full device width
    zIndex: -2,
    minHeight: screenHeight * 0.6, // give a fixed % of screen height (40% here)
    opacity: 0.3,
  },
  streakGradientOverlay: {
    position: 'absolute',
    top: verticalScale(80),
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: -1, // Higher than animation to be on top
    opacity: 1,
  },
  streakContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1,
  },
  streakTitle: {
    fontSize: moderateScale(14, 1.5),
    fontFamily: 'NotoSerif400',
    color: COLORS.black,
    textAlign: 'center',
    lineHeight: moderateScale(21, 1.5),
    marginBottom: verticalScale(20),
    marginTop: verticalScale(30),
    width: '100%',
    includeFontPadding: isAndroid ? false : undefined,
    textAlignVertical: isAndroid ? 'center' : undefined,
  },
  streakNumberContainer: {
    alignItems: 'center',
  },
  streakNumberGradient: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: scale(10),
  },
  streakTextContainer: {
    alignItems: 'center',
    // gap: 2,
    backgroundColor: COLORS.white,
    paddingHorizontal: scale(15),
    paddingTop: verticalScale(10),
  },
  streakNumber: {
    fontSize: moderateScale(80, 1),
    fontFamily: 'NotoSerif600', // Use serif for streak numbers
    lineHeight: moderateScale(100, 0.5),
    textAlign: 'center',
    verticalAlign: 'middle',
    includeFontPadding: isAndroid ? false : undefined,
    textAlignVertical: isAndroid ? 'center' : undefined,
  },
  streakLabel: {
    fontSize: moderateScale(12, 1.5),
    color: COLORS.black,
    fontFamily: 'serif', // Use system serif font
    lineHeight: moderateScale(18, 1.5),
    backgroundColor: COLORS.white,
    paddingHorizontal: scale(30),
    paddingTop: scale(8),
    includeFontPadding: isAndroid ? false : undefined,
    textAlignVertical: isAndroid ? 'center' : undefined,
  },
  top20Badge: {
    backgroundColor: '#FFFDEC',
    paddingHorizontal: moderateScale(6),
    paddingVertical: moderateScale(4),
    borderRadius: isAndroid ? 4 : 0,
  },
  top20Text: {
    fontSize: moderateScale(12, 1.5),
    fontFamily: FONT_FAMILIES['Inter-Regular'],
    color: '#F6C34C',
    lineHeight: moderateScale(15, 1.5),
    includeFontPadding: isAndroid ? false : undefined,
    textAlignVertical: isAndroid ? 'center' : undefined,
  },
  milestonesContainer: {
    width: '100%',
    paddingTop: verticalScale(20),    // Reduced from 40
    paddingBottom: verticalScale(16), // Reduced from 40
    paddingHorizontal: scale(20),
    backgroundColor: COLORS.white,
    borderRadius: 10,
    position: 'relative',
    zIndex: 2,
    marginHorizontal: isAndroid ? 0 : undefined,
  },
  milestonesProgress: {
    height: verticalScale(51),
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    minHeight: isAndroid ? 51 : undefined,
  },
  milestoneVector1: {
    position: 'absolute',
    top: 6,
    left: 15,
    right: 15,
    height: 2,
    backgroundColor: 'rgba(193, 126, 201, 0.3)',
    borderRadius: 1,
  },
  milestoneVector2: {
    position: 'absolute',
    top: 6,
    left: 15,
    width: 20,
    height: 2,
    backgroundColor: COLORS.warmPurple,
    borderRadius: 1,
  },
  progressLine: {
    position: 'absolute',
    top: 6,
    left: 15,
    right: 15,
    height: 1,
    backgroundColor: '#D9D9D9',
  },
  progressLineActive: {
    height: 3,
    borderRadius: 1.5,
  },
  progressLineContainer: {
    position: 'absolute',
    top: 5,
    left: 15,
    right: 15,
    height: 3,
  },
  milestoneItem: {
    alignItems: 'center',
    gap: scale(10),
    flex: 1,
  },
  milestoneDot: {
    width: scale(12),
    height: scale(12),
    borderRadius: moderateScale(6),
  },
  milestoneTextContainer: {
    alignItems: 'center',
    gap: moderateScale(2),
  },
  milestoneName: {
    fontSize: moderateScale(12, 1.5),
    fontFamily: FONT_FAMILIES['Inter-Regular'],
    lineHeight: moderateScale(15, 1.5),
    includeFontPadding: isAndroid ? false : undefined,
    textAlignVertical: isAndroid ? 'center' : undefined,
  },
  milestoneDay: {
    fontSize: moderateScale(8, 1.5),
    fontFamily: FONT_FAMILIES['Inter-Regular'],
    lineHeight: moderateScale(10, 1.5),
    includeFontPadding: isAndroid ? false : undefined,
    textAlignVertical: isAndroid ? 'center' : undefined,
  },
  rewardsContainer: {
    paddingHorizontal: scale(20),
    paddingBottom: verticalScale(40),
  },
  dividerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: verticalScale(8),     // Added top margin
    marginBottom: verticalScale(16), // Reduced from 26
    gap: moderateScale(6),
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: COLORS.greyLight,
  },
  dividerText: {
    fontSize: moderateScale(14, 1.5),
    color: COLORS.greyMedium,
    fontFamily: 'NotoSerif400',
    lineHeight: moderateScale(21, 1.5),
    includeFontPadding: isAndroid ? false : undefined,
    textAlignVertical: isAndroid ? 'center' : undefined,
  },
  rewardsList: {
    gap: verticalScale(20),
    marginBottom: verticalScale(26),
  },
  // In progress state styles
  streakTextInProgress: {
    color: COLORS.warmPurple,
  },
  rewardItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scale(16),
    minHeight: isAndroid ? 80 : undefined,
  },
  rewardIconContainer: {
    width: moderateScale(62),
    minHeight: moderateScale(62),
    height: '100%',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: moderateScale(5),
    ...(isAndroid && {
      elevation: 1,
      shadowColor: COLORS.shadow,
      shadowOffset: { width: 0, height: verticalScale(1) },
      shadowOpacity: 0.1,
      shadowRadius: 1,
    }),
  },
  rewardIcon: {
    fontSize: moderateScale(32, 1.5),
  },
  rewardContent: {
    flex: 1,
    gap: scale(10),
  },
  rewardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: moderateScale(5),
  },
  rewardTitle: {
    fontSize: moderateScale(14, 1.5),
    color: COLORS.black,
    fontFamily: 'NotoSerif400',
    lineHeight: moderateScale(21, 1.5),
    includeFontPadding: isAndroid ? false : undefined,
    textAlignVertical: isAndroid ? 'center' : undefined,
  },
  rewardDescription: {
    fontSize: moderateScale(12, 1.5),
    color: COLORS.greyLight,
    fontFamily: FONT_FAMILIES['Inter-Regular'],
    lineHeight: moderateScale(15, 1.5),
    includeFontPadding: isAndroid ? false : undefined,
    textAlignVertical: isAndroid ? 'center' : undefined,
  },
  personalizeButtonGradient: {
    borderRadius: 10,
    padding: moderateScale(2),
  },
  personalizeButton: {
    backgroundColor: COLORS.white,
    borderRadius: 8,
    paddingVertical: moderateScale(9),
    width: '100%',
    paddingHorizontal: scale(14),
    minHeight: isAndroid ? 36 : undefined,
  },
  gradientTextContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  gradientTextBackground: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
  },
  personalizeButtonText: {
    fontSize: moderateScale(12, 1.5),
    fontFamily: FONT_FAMILIES['Inter-Regular'],
    lineHeight: moderateScale(22, 1.5),
    textAlign: 'center',
    includeFontPadding: isAndroid ? false : undefined,
    textAlignVertical: isAndroid ? 'center' : undefined,
  },
  rewardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressBar: {
    flex: 1,
    height: moderateScale(13),
    backgroundColor: '#EEE1F4',
    borderRadius: moderateScale(6.5),
    marginRight: scale(16),
  },
  progressFill: {
    height: '100%',
    borderRadius: moderateScale(6.5),
  },
  streakText: {
    fontSize: moderateScale(10, 1.5),
    color: COLORS.warmPurple,
    fontFamily: FONT_FAMILIES['Inter-Regular'],
    lineHeight: moderateScale(12.5, 1.5),
    includeFontPadding: isAndroid ? false : undefined,
    textAlignVertical: isAndroid ? 'center' : undefined,
  },
  // Your Status / Preferences Section
  preferencesSection: {
    marginHorizontal: scale(20),
    marginTop: verticalScale(4),   // Reduced from 12 - closer to milestones
    marginBottom: verticalScale(8), // Reduced from 16 - closer to Seed Rewards
    backgroundColor: '#F8F4FF',
    borderRadius: moderateScale(16),
    padding: scale(14),  // Slightly reduced from 16
  },
  preferencesSectionTitle: {
    fontSize: moderateScale(16, 1.5),
    fontFamily: FONT_FAMILIES['Inter-SemiBold'],
    color: '#4A3D5C',
    marginBottom: verticalScale(8),  // Reduced from 12 for tighter spacing
  },
  preferenceItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: verticalScale(8),  // Reduced from 10 for consistent spacing
    borderBottomWidth: 1,
    borderBottomColor: '#E8E1F0',
  },
  preferenceLabel: {
    fontSize: moderateScale(14, 1.5),
    fontFamily: FONT_FAMILIES['Inter-Regular'],
    color: '#6B5B7A',
  },
  preferenceValue: {
    fontSize: moderateScale(14, 1.5),
    fontFamily: FONT_FAMILIES['Inter-SemiBold'],
    color: '#8B5CF6',
    maxWidth: '50%',
    textAlign: 'right',
  },
  // Celebration overlay styles
  celebrationOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
  },
  celebrationEmoji: {
    fontSize: moderateScale(100),
  },
});
