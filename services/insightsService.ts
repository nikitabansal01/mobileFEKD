/**
 * Insights Service
 * 
 * Fetches analytics data for Symptom Patterns feature (requires 14-day streak reward).
 */
import { getAuth } from 'firebase/auth';
import { Platform } from 'react-native';
import { cancellableInsightsToken } from './personalInsightsService';
import { parseCalendarDate } from '../utils/calendarDate';

const getApiBaseUrl = () => {
    const envUrl = process.env.EXPO_PUBLIC_API_URL;
    if (envUrl) return envUrl;
    return Platform.OS === 'android' ? 'http://10.0.2.2:8000' : 'http://localhost:8000';
};

const API_BASE_URL = getApiBaseUrl();


// ═══════════════════════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════════════════════

export interface CategoryStats {
    category: string;
    total: number;
    completed: number;
    liked: number;
    disliked: number;
    completion_rate: number;
}

export interface WeeklyTrend {
    week_start: string;
    food_completed: number;
    movement_completed: number;
    mindfulness_completed: number;
    total_completed: number;
    total_assigned?: number;
}

export interface SymptomPatternsResponse {
    period_days: number;
    category_breakdown: CategoryStats[];
    weekly_trends: WeeklyTrend[];
    top_liked_categories: string[];
    insights: string[];
    period_start?: string;
    period_end?: string;
}

export interface QuickSummary {
    total_completed: number;
    current_streak: number;
    longest_streak: number;
}

// ═══════════════════════════════════════════════════════════════════════════════
// SERVICE
// ═══════════════════════════════════════════════════════════════════════════════

class InsightsService {
    private async read(path: string, signal?: AbortSignal): Promise<any> {
        const user = getAuth().currentUser;
        if (!user) throw new Error('Not authenticated');
        const controller = new AbortController();
        const cancel = () => controller.abort();
        if (signal?.aborted) cancel();
        signal?.addEventListener('abort', cancel, { once: true });
        const timeout = setTimeout(cancel, 12000);
        try {
            const token = await cancellableInsightsToken(user, controller.signal);
            if (getAuth().currentUser?.uid !== user.uid) throw new Error('Account changed');
            const response = await fetch(`${API_BASE_URL}/api/v1/insights${path}`, {
                method: 'GET', signal: controller.signal,
                headers: { Authorization: `Bearer ${token}` },
            });
            if (response.status === 403 && path === '/symptom-patterns') throw new Error('REWARD_REQUIRED');
            if (!response.ok) throw new Error('Could not load insight records');
            const data = await response.json();
            if (controller.signal.aborted || getAuth().currentUser?.uid !== user.uid) throw new Error('Account changed or request cancelled');
            return data;
        } finally { clearTimeout(timeout); signal?.removeEventListener('abort', cancel); }
    }
    /**
     * Get symptom patterns (requires 14-day streak reward)
     */
    async getSymptomPatterns(signal?: AbortSignal): Promise<SymptomPatternsResponse> {
        const data = await this.read('/symptom-patterns', signal);
        const count = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;
        if (!data || !count(data.period_days) || !Array.isArray(data.category_breakdown) ||
            !Array.isArray(data.weekly_trends) || !Array.isArray(data.insights) || !Array.isArray(data.top_liked_categories)) throw new Error('Invalid pattern records');
        if (data.category_breakdown.some((row: any) => !row || typeof row.category !== 'string' ||
            !['total', 'completed', 'liked', 'disliked'].every(key => count(row[key])) || row.completed > row.total ||
            !Number.isFinite(row.completion_rate) || row.completion_rate < 0 || row.completion_rate > 100)) throw new Error('Invalid category records');
        if (data.weekly_trends.some((row: any) => !row || !parseCalendarDate(row.week_start) ||
            !['food_completed', 'movement_completed', 'mindfulness_completed', 'total_completed'].every(key => count(row[key])) ||
            (row.total_assigned !== undefined && (!count(row.total_assigned) || row.total_completed > row.total_assigned)))) throw new Error('Invalid weekly records');
        if (!data.insights.every((value: unknown) => typeof value === 'string') ||
            !data.top_liked_categories.every((value: unknown) => typeof value === 'string')) throw new Error('Invalid pattern text');
        return data;
    }

    /**
     * Get quick summary (no reward required)
     */
    async getQuickSummary(signal?: AbortSignal): Promise<QuickSummary> {
        const data = await this.read('/summary', signal);
        if (!data || !['total_completed', 'current_streak', 'longest_streak'].every(key => Number.isSafeInteger(data[key]) && data[key] >= 0)) throw new Error('Invalid summary records');
        return data;
    }
}

export const insightsService = new InsightsService();
