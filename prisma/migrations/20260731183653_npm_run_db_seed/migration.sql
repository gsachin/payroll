-- AlterTable
ALTER TABLE "User" ADD COLUMN "aadhaarNumber" TEXT;
ALTER TABLE "User" ADD COLUMN "address" TEXT;
ALTER TABLE "User" ADD COLUMN "employmentStatus" TEXT DEFAULT 'ACTIVE';
ALTER TABLE "User" ADD COLUMN "joiningDate" DATETIME;
ALTER TABLE "User" ADD COLUMN "labourRate" REAL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN "labourRateType" TEXT DEFAULT 'DAILY_WAGE';
ALTER TABLE "User" ADD COLUMN "mobileNumber" TEXT;
ALTER TABLE "User" ADD COLUMN "panNumber" TEXT;
ALTER TABLE "User" ADD COLUMN "profilePhotoUrl" TEXT;

-- CreateTable
CREATE TABLE "EmployeeAuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "action" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "organizationId" TEXT,
    "details" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmployeeAuditLog_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "EmployeeAuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "EmployeeAuditLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
