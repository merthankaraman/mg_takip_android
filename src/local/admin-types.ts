export interface AdminUser {
  id: string;
  email: string;
  isAdmin: boolean;
  approved: boolean;
  disabled: boolean;
  createdAt: number;
  lastLoginAt: number | null;
  samples: number;
  samples7: number;
  vehicles: number;
  requests30: number;
  lastPollAt: number | null;
  nextPollAt: number | null;
}

export interface AdminFeedback {
  id: number;
  userId?: string;
  email: string;
  message: string;
  context?: string | null;
  createdAt: number;
  status: string;
  telegramSent?: boolean;
}

export interface AdminEvent {
  ts: number;
  kind: string;
  message: string;
  vin: string | null;
  email: string;
}

export type BillingPlan = 'local' | 'server' | 'lifetime';

export interface BillingVehicle {
  vin: string;
  title: string;
  status: 'trial' | 'active' | 'expired';
  unlimited: boolean;
  plan?: BillingPlan | null;
  trialActive: boolean;
  trialStartedAt: number;
  trialEndsAt: number;
  paidUntil: number | null;
  effectiveUntil: number | null;
}

export interface BillingMember {
  userId: string;
  email: string;
  status: 'frozen' | 'trial' | 'active' | 'none';
  unlimited: boolean;
  plan?: BillingPlan | null;
  trialActive: boolean;
  vehicles: BillingVehicle[];
}

export interface AdminSyncData {
  users: AdminUser[];
  feedback: AdminFeedback[];
  events: AdminEvent[];
  members: BillingMember[];
  defaultTrialMonths: number;
}
