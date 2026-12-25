export type OrganizationOption = { id: string; name: string };

export type FormValues = {
  fullName: string;
  employeeCode: string;
  dob: string;
  gender: string;
  mobileNumber: string;
  email: string;
  aadhaarNumber: string;
  panNumber: string;
  fatherName: string;
  maritalStatus: string;
  bloodGroup: string;
  nationality: string;
  joiningDate: string;
  designation: string;
  roleCategory: string;
  skillTrade: string;
  organizationId: string;
  employmentType: string;
  dailyWage: string;
  overtimeRate: string;
  salaryType: string;
  pfNumber: string;
  esiNumber: string;
  uanNumber: string;
  workLocation: string;
  supervisor: string;
  status: string;
  role: "EMPLOYEE" | "ADMIN";
  addressType: "PERMANENT" | "CURRENT";
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pincode: string;
};

export type FieldErrors = Partial<Record<keyof FormValues, string[]>>;

export type EmployeeStepProps = {
  formValues: FormValues;
  handleChange: (field: keyof FormValues, value: string) => void;
  getFieldError: (field: keyof FormValues) => string | undefined;
  organizations: OrganizationOption[];
};
