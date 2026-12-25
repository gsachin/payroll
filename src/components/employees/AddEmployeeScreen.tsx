"use client";

import Link from "next/link";
import { useEffect, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import {
  createEmployeeAction,
  updateEmployeeAction,
} from "@/features/employees/actions";
import { useToast } from "@/components/ui/ToastProvider";
import { PersonalInformation } from "@/components/employees/PersonalInformation";
import { EmploymentInformation } from "@/components/employees/EmploymentInformation";
import { AddressInformation } from "@/components/employees/AddressInformation";
import { Documents } from "@/components/employees/Documents";
import { BankDetails } from "@/components/employees/BankDetails";
import { EmergencyContact } from "@/components/employees/EmergencyContact";
import { ReviewConfirm } from "@/components/employees/ReviewConfirm";
import { StepFooter } from "@/components/employees/StepFooter";
import type {
  FormValues,
  FieldErrors,
  OrganizationOption,
} from "@/components/employees/types";

type EmployeeEditData = FormValues & {
  id: string;
};

type AddEmployeeScreenProps = {
  organizations: OrganizationOption[];
  mode: "create" | "edit";
  employee?: EmployeeEditData;
};

const defaultFormValues: FormValues = {
  fullName: "",
  employeeCode: "",
  dob: "",
  gender: "",
  mobileNumber: "",
  email: "",
  aadhaarNumber: "",
  panNumber: "",
  fatherName: "",
  maritalStatus: "",
  bloodGroup: "",
  nationality: "",
  joiningDate: "",
  designation: "",
  roleCategory: "",
  skillTrade: "",
  organizationId: "",
  employmentType: "",
  dailyWage: "",
  overtimeRate: "",
  salaryType: "",
  pfNumber: "",
  esiNumber: "",
  uanNumber: "",
  workLocation: "",
  supervisor: "",
  status: "ACTIVE",
  role: "EMPLOYEE",
  addressType: "PERMANENT",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  pincode: "",
};

const steps = [
  "Personal Information",
  "Employment Information",
  "Address Information",
  "Documents",
  "Bank Details",
  "Emergency Contact",
  "Review & Confirm",
];

const requiredFieldsByStep: Record<number, Array<keyof FormValues>> = {
  1: ["fullName", "email", "role", "mobileNumber"],
  2: ["designation", "roleCategory", "employmentType", "status"],
  3: ["addressLine1", "city", "state", "pincode"],
  4: [],
  5: [],
  6: [],
  7: [],
};

export default function AddEmployeeScreen({
  organizations,
  mode,
  employee,
}: AddEmployeeScreenProps) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [activeStep, setActiveStep] = useState(1);
  const [formValues, setFormValues] = useState<FormValues>(
    employee ?? defaultFormValues,
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  useEffect(() => {
    if (employee) {
      setFormValues(employee);
      setActiveStep(1);
    } else {
      setFormValues(defaultFormValues);
    }
  }, [employee]);

  const handleChange = (field: keyof FormValues, value: string) => {
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setFormValues((current) => ({ ...current, [field]: value }));
  };

  const getFieldError = (field: keyof FormValues) => fieldErrors[field]?.[0];

  const isStepValid = (step: number) => {
    const requiredFields = requiredFieldsByStep[step] ?? [];
    return requiredFields.every((field) => formValues[field].trim() !== "");
  };

  const handleNextStep = () => {
    if (activeStep < steps.length && isStepValid(activeStep)) {
      setActiveStep((current) => current + 1);
    }
  };

  const renderStepContent = () => {
    const stepProps = {
      formValues,
      handleChange,
      getFieldError,
      organizations,
    };

    switch (activeStep) {
      case 1:
        return <PersonalInformation {...stepProps} />;
      case 2:
        return <EmploymentInformation {...stepProps} />;
      case 3:
        return <AddressInformation {...stepProps} />;
      case 4:
        return <Documents {...stepProps} />;
      case 5:
        return <BankDetails {...stepProps} />;
      case 6:
        return <EmergencyContact {...stepProps} />;
      case 7:
        return <ReviewConfirm {...stepProps} />;
      default:
        return null;
    }
  };

  const canSave = isStepValid(1);
  const canAdvance =
    activeStep < steps.length && (activeStep === 1 ? canSave : true);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFieldErrors({});

    if (!canSave) {
      const personalErrors: FieldErrors = {};
      requiredFieldsByStep[1].forEach((field) => {
        if (!formValues[field].trim()) {
          personalErrors[field] = ["This field is required."];
        }
      });
      setFieldErrors(personalErrors);
      toast.error("Please complete personal information before saving.", 4000);
      return;
    }

    startTransition(async () => {
      try {
        const address =
          `${formValues.addressLine1} ${formValues.addressLine2}`.trim() ||
          undefined;

        if (mode === "create") {
          const result = await createEmployeeAction({
            name: formValues.fullName,
            employeeCode: formValues.employeeCode,
            email: formValues.email,
            password: undefined,
            confirmPassword: undefined,
            role: formValues.role,
            mobileNumber: formValues.mobileNumber,
            aadhaarNumber: formValues.aadhaarNumber,
            panNumber: formValues.panNumber,
            address,
            profilePhotoUrl: undefined,
            dateOfBirth: formValues.dob || undefined,
            gender: formValues.gender || undefined,
            fatherOrHusbandName: formValues.fatherName || undefined,
            maritalStatus: formValues.maritalStatus || undefined,
            bloodGroup: formValues.bloodGroup || undefined,
            nationality: formValues.nationality || undefined,
            joiningDate: formValues.joiningDate || undefined,
            designation: formValues.designation || undefined,
            roleCategory: formValues.roleCategory || undefined,
            skillTrade: formValues.skillTrade || undefined,
            employmentType: formValues.employmentType || undefined,
            dailyWage: formValues.dailyWage
              ? parseFloat(formValues.dailyWage)
              : undefined,
            overtimeRate: formValues.overtimeRate
              ? parseFloat(formValues.overtimeRate)
              : undefined,
            salaryType: formValues.salaryType || undefined,
            pfNumber: formValues.pfNumber || undefined,
            esiNumber: formValues.esiNumber || undefined,
            uanNumber: formValues.uanNumber || undefined,
            workLocation: formValues.workLocation || undefined,
            supervisor: formValues.supervisor || undefined,
            status: formValues.status || undefined,
            addressType: formValues.addressType || undefined,
            addressLine1: formValues.addressLine1 || undefined,
            addressLine2: formValues.addressLine2 || undefined,
            city: formValues.city || undefined,
            state: formValues.state || undefined,
            pincode: formValues.pincode || undefined,
            organizationId: formValues.organizationId || undefined,
          });

          if (!result.success) {
            if (result.fieldErrors) {
              const fe = result.fieldErrors as Record<string, string[]>;
              setFieldErrors(fe as FieldErrors);
              const msg = Object.values(fe).flat().join(" • ");
              toast.error(
                msg || result.error || "Please fix the validation errors.",
                4000,
              );
            } else {
              toast.error(
                result.error || "Unable to save employee. Please try again.",
              );
            }
            return;
          }

          toast.success("Employee saved successfully", 1200);
          setTimeout(
            () => router.push("/dashboard/super-admin/employees"),
            1200,
          );
          return;
        }

        if (!employee?.id) {
          toast.error("Unable to update employee: missing employee data.");
          return;
        }

        const updateResult = await updateEmployeeAction({
          id: employee.id,
          name: formValues.fullName,
          email: formValues.email,
          password: undefined,
          employeeCode: formValues.employeeCode,
          role: formValues.role,
          mobileNumber: formValues.mobileNumber,
          aadhaarNumber: formValues.aadhaarNumber,
          panNumber: formValues.panNumber,
          address,
          profilePhotoUrl: undefined,
          dateOfBirth: formValues.dob || undefined,
          gender: formValues.gender || undefined,
          fatherOrHusbandName: formValues.fatherName || undefined,
          maritalStatus: formValues.maritalStatus || undefined,
          bloodGroup: formValues.bloodGroup || undefined,
          nationality: formValues.nationality || undefined,
          joiningDate: formValues.joiningDate || undefined,
          designation: formValues.designation || undefined,
          roleCategory: formValues.roleCategory || undefined,
          skillTrade: formValues.skillTrade || undefined,
          employmentType: formValues.employmentType || undefined,
          dailyWage: formValues.dailyWage
            ? parseFloat(formValues.dailyWage)
            : undefined,
          overtimeRate: formValues.overtimeRate
            ? parseFloat(formValues.overtimeRate)
            : undefined,
          salaryType: formValues.salaryType || undefined,
          pfNumber: formValues.pfNumber || undefined,
          esiNumber: formValues.esiNumber || undefined,
          uanNumber: formValues.uanNumber || undefined,
          workLocation: formValues.workLocation || undefined,
          supervisor: formValues.supervisor || undefined,
          status: formValues.status || undefined,
          addressLine1: formValues.addressLine1 || undefined,
          addressLine2: formValues.addressLine2 || undefined,
          city: formValues.city || undefined,
          state: formValues.state || undefined,
          pincode: formValues.pincode || undefined,
          organizationId: formValues.organizationId || undefined,
        });

        if (!updateResult.success) {
          if (updateResult.fieldErrors) {
            const fe = updateResult.fieldErrors as Record<string, string[]>;
            setFieldErrors(fe as FieldErrors);
            const msg = Object.values(fe).flat().join(" • ");
            toast.error(
              msg || updateResult.error || "Unable to update employee.",
            );
          } else {
            toast.error(updateResult.error || "Unable to update employee.");
          }
          return;
        }

        toast.success("Employee updated successfully.");
        setTimeout(() => router.push("/dashboard/super-admin/employees"), 1200);
      } catch (error) {
        toast.error("Unable to save employee. Please try again.");
      }
    });
  };

  return (
    <div className="min-h-screen">
      <div className="mx-auto max-w-8xl space-y-6">
        <div className="flex flex-col gap-4 rounded-lg bg-white px-6 py-5 shadow-card  border border-slate-200 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
              <Link
                href="/dashboard"
                className="font-medium text-slate-700 hover:text-slate-900"
              >
                Dashboard
              </Link>
              <span>/</span>
              <span className="text-slate-500">Workforce</span>
              <span>/</span>
              <Link
                href="/dashboard/super-admin/employees"
                className="font-medium text-slate-700 hover:text-slate-900"
              >
                Employees
              </Link>
              <span>/</span>
              <span className="font-semibold text-slate-900">
                {mode === "edit" ? "Edit Employee" : "Add Employee"}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link
              href="/dashboard/super-admin/employees"
              className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </Link>
          </div>
        </div>

        <div className="grid gap-4 xl:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="rounded-lg border border-slate-200 bg-white p-3 shadow-card">
            <ol className="relative">
              {steps.map((step, index) => {
                const isActive = activeStep === index + 1;

                return (
                  <li
                    key={step}
                    className={`relative flex items-start gap-2 ${index !== steps.length - 1 ? "pb-8" : ""}`}
                  >
                    {index !== steps.length - 1 && (
                      <div className="absolute left-[16px] top-8 h-full w-px bg-slate-200" />
                    )}

                    <button
                      type="button"
                      onClick={() => setActiveStep(index + 1)}
                      className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-sm font-semibold transition-all ${
                        isActive
                          ? "border-blue-600 bg-blue-600 text-white shadow-md shadow-blue-200"
                          : "border-slate-200 bg-slate-100 text-slate-500"
                      }`}
                    >
                      {index + 1}
                    </button>

                    <div className="pt-1">
                      <p
                        className={`text-sm ${isActive ? "font-semibold text-slate-900" : "font-medium text-slate-500"}`}
                      >
                        {step}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </aside>

          <section className="space-y-6">
            <form
              id="add-employee-form"
              className="space-y-6"
              onSubmit={handleSubmit}
            >
              {renderStepContent()}

              <StepFooter
                activeStep={activeStep}
                totalSteps={steps.length}
                canAdvance={canAdvance}
                canSave={canSave}
                onBack={() =>
                  setActiveStep((current) => Math.max(1, current - 1))
                }
                onNext={handleNextStep}
                isPending={isPending}
              />
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
