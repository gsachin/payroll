-- CreateTable
CREATE TABLE "project_assignments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "clientId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "jobRoleId" TEXT,
    "supervisorId" TEXT,
    "startDate" DATETIME,
    "endDate" DATETIME,
    "billRateOverride" REAL,
    "costRateOverride" REAL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "project_assignments_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "project_assignments_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "project_assignments_jobRoleId_fkey" FOREIGN KEY ("jobRoleId") REFERENCES "job_roles" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "project_assignments_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "project_assignment_employees" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "assignmentId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "allocationPercent" INTEGER DEFAULT 100,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "project_assignment_employees_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "project_assignments" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "project_assignment_employees_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "project_assignment_employees_assignmentId_employeeId_key" ON "project_assignment_employees"("assignmentId", "employeeId");
