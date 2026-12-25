export type ClientProfileData = {
  id: string;
  name: string;
  legalName: string | null;
  gstNumber: string | null;
  panNumber: string | null;
  businessType: string;
  industry: string;
  description: string | null;
  contactPersonName: string;
  designation: string | null;
  phoneNumber: string;
  email: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string;
  pinCode: string;
  country: string;
  website: string | null;
};

export type ClientProject = {
  id: string;
  name: string;
  code: string | null;
  status: string;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
};

export type WorkforceMember = {
  id: string;
  name: string;
  employeeCode: string | null;
  mobileNumber: string | null;
  employmentStatus: string;
  projects: string[];
  roles: string[];
};

export type ClientInvoice = {
  id: string;
  invoiceNumber: string;
  billingPeriod: string;
  invoiceDate: string;
  invoiceAmount: number;
  status: string;
  projectName: string;
  createdAt: string;
};

export type ClientActivity = {
  id: string;
  title: string;
  detail: string;
  createdAt: string;
};

export type ClientProfileTabProps = {
  client: ClientProfileData;
  projects: ClientProject[];
  workforce: WorkforceMember[];
  invoices: ClientInvoice[];
  activity: ClientActivity[];
};
