export type TaskSummary = {
  title: string;
  dueLabel?: string;
};

export type AgendaItem = {
  title: string;
  timeLabel: string;
};

export type ProjectProgress = {
  project: string;
  phase: string;
  nextTask?: string;
};

export type MorningBriefingInput = {
  assistantName: string;
  userName: string;
  dateLabel: string;
  weatherSummary?: string;
  pendingTasks: TaskSummary[];
  agenda: AgendaItem[];
  projects: ProjectProgress[];
};

export type MorningBriefing = MorningBriefingInput & {
  spokenText: string;
  createdAt: string;
};

export type ActionKind =
  | "read_context"
  | "create_task"
  | "update_task"
  | "create_draft"
  | "send_message"
  | "create_calendar_event"
  | "delete_data";

export type ActionRequest = {
  kind: ActionKind;
  summary: string;
  recipient?: string;
  content?: string;
};

export type ActionDecision = {
  allowed: boolean;
  requiresApproval: boolean;
  reason: string;
  approvalSummary?: string;
};

