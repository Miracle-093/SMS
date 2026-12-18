import type React from "react";

export type Session = {
  accessToken: string;
  user: { id: string; schoolId: string; displayName: string; email: string; mustChangePassword: boolean };
};

export type PortalHome = {
  student: { admissionNo: string; firstName: string; lastName: string; currentClass?: { name: string }; currentStream?: { name: string } };
  finance: { expected: number; paid: number; balance: number };
  latestReport?: { grade: string; averageScore: string | number; status: string } | null;
  announcements: Array<{ id: string; title: string; message: string; priority: string; publishAt: string }>;
  notifications: Array<{ id: string; title: string; body: string; readAt?: string | null; createdAt: string }>;
  timetable: Array<{ id: string; dayOfWeek: number; periodNumber: number; startsAt: string; endsAt: string; subjectId: string; subject?: { name: string; code: string } | null; teacher?: { firstName: string; lastName: string } | null; room?: string | null }>;
};

export const primaryViews = ["home", "academics", "finance", "timetable", "more"] as const;
export const loadableViews = ["home", "academics", "finance", "timetable", "announcements", "notifications"] as const;

export type LoadableView = (typeof loadableViews)[number];
export type StudentIdentity = PortalHome["student"];
export type TableColumn<T> = { heading: string; render: (row: T) => React.ReactNode; align?: "right" };
export const demoMode = import.meta.env.DEV || import.meta.env.VITE_DEMO_MODE === "true";
export const demoUsername = "sat-s1-001";
export const demoPassword = "StudentPass123";
