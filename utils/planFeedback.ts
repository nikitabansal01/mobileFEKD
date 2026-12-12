interface FeedbackStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

// One most-recent acknowledgement per account; no health content is cached.
const feedbackKey = (uid: string) => `auvra_plan_feedback:${uid}`;

export async function hasAcknowledgedPlan(storage: FeedbackStorage, uid: string, planId: number, serverConfirmed?: boolean) {
  if (typeof serverConfirmed === 'boolean') return serverConfirmed;
  // Older Render versions omit this field; retain their local fallback.
  return await storage.getItem(feedbackKey(uid)) === String(planId);
}

export async function acknowledgePlan(storage: FeedbackStorage, uid: string, planId: number) {
  await storage.setItem(feedbackKey(uid), String(planId));
}
