export type Role = 'super_admin' | 'hr_manager' | 'department_manager' | 'employee';

export interface Permissions {
  viewAllEmployees: boolean;
  manageEmployees: boolean;
  viewSensitiveEmployeeData: boolean;
  approveLeaves: boolean;
  viewTeamAttendance: boolean;
  manageAttendance: boolean;
  manageShifts: boolean;
  manageHolidays: boolean;
  manageAnnouncements: boolean;
  manageLeaveTypes: boolean;
  viewReports: boolean;
  viewAudit: boolean;
  manageSettings: boolean;
  manageUsers: boolean;
  manageDepartments: boolean;
  viewDirectory: boolean;
}

export interface User {
  id: number;
  email: string;
  role: Role;
  employeeId: number | null;
  name: string;
  firstName: string | null;
  lastName: string | null;
  empCode: string | null;
  departmentId: number | null;
  avatarColor: string | null;
  permissions: Permissions;
}

export interface EmployeeSummary {
  id: number;
  empCode: string;
  firstName: string;
  lastName: string;
  departmentName?: string | null;
  designation?: string | null;
  joinDate: string;
  status: string;
  phone?: string | null;
  workMode?: string | null;
  shiftName?: string | null;
  shiftStart?: string | null;
  shiftEnd?: string | null;
  weeklyOffs?: string | null;
}

export interface MeResponse {
  user: User;
  employee: EmployeeSummary | null;
  todayAttendance: {
    status: string;
    clockIn: string | null;
    clockOut: string | null;
    workedMinutes: number;
    lateMinutes: number;
  } | null;
  unreadNotifications: number;
}

export interface Employee {
  id: number;
  empCode: string;
  firstName: string;
  lastName: string;
  fullName: string;
  initials: string;
  email: string;
  personalEmail?: string | null;
  phone?: string | null;
  altPhone?: string | null;
  dob?: string | null;
  gender?: string | null;
  maritalStatus?: string | null;
  bloodGroup?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  permanentAddress?: string | null;
  emergencyName?: string | null;
  emergencyRelation?: string | null;
  emergencyPhone?: string | null;
  joinDate: string;
  confirmationDate?: string | null;
  probationEndDate?: string | null;
  exitDate?: string | null;
  exitReason?: string | null;
  status: string;
  departmentId: number | null;
  departmentName?: string | null;
  designationId?: number | null;
  designationTitle?: string | null;
  managerId?: number | null;
  managerName?: string | null;
  managerCode?: string | null;
  defaultShiftId?: number | null;
  shiftName?: string | null;
  employmentType: string;
  workMode: string;
  workLocation?: string | null;
  ctc?: number | null;
  bankName?: string | null;
  bankAccount?: string | null;
  ifsc?: string | null;
  pan?: string | null;
  aadhaar?: string | null;
  uan?: string | null;
  pfNumber?: string | null;
  esiNumber?: string | null;
  noticePeriodDays?: number | null;
  bio?: string | null;
  avatarColor: string;
  userRole?: Role;
  userActive?: number | boolean;
  [key: string]: unknown;
}

export interface AttendanceDay {
  id: number | null;
  employeeId: number;
  employeeName?: string;
  empCode?: string;
  avatarColor?: string;
  departmentId?: number | null;
  departmentName?: string | null;
  designation?: string | null;
  date: string;
  status: string;
  displayStatus?: string;
  clockIn: string | null;
  clockOut: string | null;
  workedMinutes: number;
  overtimeMinutes: number;
  lateMinutes: number;
  earlyMinutes?: number;
  note?: string | null;
  shiftName?: string | null;
  shiftStart?: string | null;
  shiftEnd?: string | null;
  source?: string;
  isManual?: number;
}

export interface AttendanceSummary {
  present: number;
  absent: number;
  late: number;
  halfDay: number;
  onLeave: number;
  weekOff: number;
  holiday: number;
  workingDays: number;
  workedMinutes: number;
  overtimeMinutes: number;
  lateMinutes: number;
  avgMinutes: number;
  attendanceRate: number | null;
}

export interface LeaveType {
  id: number;
  name: string;
  code: string;
  description?: string | null;
  color: string;
  annualQuota: number;
  isPaid: number;
  appliesToGender?: string | null;
  minNoticeDays: number;
  isActive: number;
  sortOrder: number;
}

export interface LeaveBalance {
  id: number;
  leaveTypeId: number;
  name: string;
  code: string;
  color: string;
  allocated: number;
  used: number;
  pending: number;
  available: number | null;
  annualQuota: number;
  isUnlimited: boolean;
}

export interface LeaveRequest {
  id: number;
  employeeId: number;
  employeeName?: string;
  empCode?: string;
  avatarColor?: string;
  departmentName?: string | null;
  designation?: string | null;
  leaveTypeId?: number;
  leaveType: string;
  leaveColor?: string;
  isPaid?: number;
  fromDate: string;
  toDate: string;
  days: number;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  isHalfDay: number;
  halfDaySession?: string | null;
  reason: string;
  contactNumber?: string | null;
  appliedAt: string;
  decidedAt?: string | null;
  decisionNote?: string | null;
  currentStep: number;
  totalSteps: number;
  pendingApproverRole?: string | null;
  pendingApproverId?: number | null;
  canAct?: boolean;
  steps?: LeaveStep[];
}

export interface LeaveStep {
  id: number;
  step: number;
  approverId: number;
  approverRole: string;
  approverName?: string;
  status: 'pending' | 'approved' | 'rejected' | 'skipped';
  comment?: string | null;
  actedAt?: string | null;
}

export interface Shift {
  id: number;
  name: string;
  code: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  graceMinutes: number;
  fullDayMinutes: number;
  halfDayMinutes: number;
  weeklyOffs: string;
  isNight: number;
  color: string;
  isActive: number;
  defaultCount?: number;
  assignedCount?: number;
}

export interface Department {
  id: number;
  name: string;
  code: string;
  description?: string | null;
  headEmployeeId?: number | null;
  headName?: string | null;
  headcount: number;
  remoteCount?: number;
  isActive: number;
}

export interface Holiday {
  id: number;
  name: string;
  date: string;
  type: 'public' | 'optional' | 'restricted';
  description?: string | null;
  location?: string | null;
}

export interface Announcement {
  id: number;
  title: string;
  body: string;
  category: string;
  audience: string;
  departmentId?: number | null;
  departmentName?: string | null;
  priority: 'normal' | 'high';
  isPinned: number;
  authorName: string;
  publishedAt: string;
  expiresAt?: string | null;
  isRead?: boolean | number;
  readCount?: number;
  audienceSize?: number;
}

export interface Notification {
  id: number;
  title: string;
  body?: string | null;
  kind: string;
  link?: string | null;
  readAt?: string | null;
  createdAt: string;
}

export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Correction {
  id: number;
  employeeId: number;
  employeeName: string;
  empCode: string;
  avatarColor?: string;
  departmentName?: string | null;
  date: string;
  requestedIn?: string | null;
  requestedOut?: string | null;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: number | null;
  reviewerName?: string | null;
  reviewedAt?: string | null;
  reviewNote?: string | null;
  createdAt: string;
  clockIn?: string | null;
  clockOut?: string | null;
  attendanceStatus?: string | null;
}

export interface DashboardResponse {
  role: Role;
  today: string;
  holiday?: Holiday | null;
  my: {
    attendance: AttendanceDay | null;
    shift: Shift | null;
    month: Record<string, number> | null;
    leaveBalances: LeaveBalance[];
    pendingLeave: number;
    pendingCorrections: number;
    upcomingLeave: Array<{ id: number; fromDate: string; toDate: string; days: number; status: string; leaveType: string; color: string }>;
  };
  weekSchedule: Array<{ date: string; shiftName?: string; startTime?: string; endTime?: string; isWeekOff: boolean; isHoliday: boolean }>;
  announcements: Array<{ id: number; title: string; category: string; priority: string; publishedAt: string; isPinned: number }>;
  upcomingHolidays: Holiday[];
  birthdays: Array<{ id: number; name: string; dob: string; avatarColor: string; departmentId: number | null }>;
  trend: Array<{ date: string; present: number; absent: number; onLeave: number; late: number }>;
  admin?: Record<string, any>;
  manager?: Record<string, any>;
}
