import type { AssignmentsResponse, CyclePhaseResponse } from '../services/homeService';

interface CompletionServices {
  completeAssignment(id: number): Promise<boolean>;
  getTodayAssignments(): Promise<AssignmentsResponse | null>;
  getCyclePhase(): Promise<CyclePhaseResponse | null>;
}

// Saving the action is authoritative. Optional Home refresh failures must not
// invite a second completion request or undo a successful acknowledgement.
export async function completeActionAndRefresh(id: number, services: CompletionServices) {
  const assignmentCompleted = await services.completeAssignment(id);
  if (!assignmentCompleted) {
    return { success: false, assignmentCompleted: false, todayAssignments: null, cyclePhaseData: null };
  }
  const [assignments, cycle] = await Promise.allSettled([
    services.getTodayAssignments(), services.getCyclePhase(),
  ]);
  return {
    success: true,
    assignmentCompleted: true,
    todayAssignments: assignments.status === 'fulfilled' ? assignments.value : null,
    cyclePhaseData: cycle.status === 'fulfilled' ? cycle.value : null,
  };
}
