-- CreateTable
CREATE TABLE "job_roles" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "projectId" TEXT,
    "grade" TEXT,
    "billRate" REAL DEFAULT 0,
    "costRate" REAL DEFAULT 0,
    "nightShiftAllowance" REAL DEFAULT 0,
    "otherAllowance" REAL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "job_roles_code_key" ON "job_roles"("code");
