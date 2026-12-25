export type EmployeeProfileRecord = {
  id: string;
  name: string;
  employeeCode: string | null;
  email: string;
  mobileNumber: string | null;
  aadhaarNumber: string | null;
  panNumber: string | null;
  address: string | null;
  profilePhotoUrl: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  fatherOrHusbandName: string | null;
  maritalStatus: string | null;
  bloodGroup: string | null;
  nationality: string | null;
  designation: string | null;
  roleCategory: string | null;
  skillTrade: string | null;
  employmentType: string | null;
  dailyWage: number | null;
  overtimeRate: number | null;
  salaryType: string | null;
  pfNumber: string | null;
  esiNumber: string | null;
  uanNumber: string | null;
  workLocation: string | null;
  supervisor: string | null;
  status: string | null;
  currentAddress: string | null;
  permanentAddress: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  document1: string | null;
  document2: string | null;
  bankName: string | null;
  branchName: string | null;
  bankAccountNumber: string | null;
  ifscCode: string | null;
  emergencyContactNumber: string | null;
  emergencyContactName: string | null;
  emergencyContactRelation: string | null;
  employmentStatus: string | null;
  joiningDate: string | null;
  lastWorkingDate: string | null;
  labourRate: number | null;
  labourRateType: string | null;
  organization: { id: string; name: string } | null;
  role: string;
  createdAt: string;
  updatedAt: string;
};

export type EmployeeAttendanceRecord = {
  id: string;
  date: string;
  status: string;
  costRate: number | null;
  billRate: number | null;
  expenses: number | null;
  expensesRecoverable: number | null;
  advancesOutstanding: number | null;
  notes: string | null;
};

export type EmployeeAssignmentRecord = {
  id: string;
  status: string;
  startDate: string | null;
  endDate: string | null;
  billRate: number | null;
  costRate: number | null;
  roleCostRate: number | null;
  clientName: string;
  projectName: string;
  jobRoleName: string | null;
  supervisorName: string | null;
};

export type EmployeeAdvanceRecord = {
  id: string;
  date: string;
  amount: number;
  reason: string | null;
  notes: string | null;
  autoDeducted: number;
  clientName: string;
  projectName: string;
};

export type EmployeeFnfData = {
  joiningDate: string | null;
  lastWorkingDate: string;
  role: string | null;
  salaryType: string | null;
  dailyRate: number;
  attendance: Array<{
    id: string;
    date: string;
    status: string;
    paymentStatus: string | null;
    costRate: number | null;
    nightShiftAllowance: number | null;
    otherAllowance: number | null;
    expensesRecoverable: number | null;
  }>;
  advances: Array<{
    id: string;
    date: string;
    amount: number;
    autoDeducted: number;
    reason: string | null;
    notes: string | null;
  }>;
};

export type EmployeeActivityRecord = {
  id: string;
  action: string;
  details: string | null;
  createdAt: string;
  actorName: string;
};

export type EmployeeProfileData = {
  attendance: EmployeeAttendanceRecord[];
  assignments: EmployeeAssignmentRecord[];
  advances: EmployeeAdvanceRecord[];
  activity: EmployeeActivityRecord[];
  currentMonth: string;
};