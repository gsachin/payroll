-- AlterTable
ALTER TABLE "Project" ADD COLUMN "accountManagerId" TEXT;
ALTER TABLE "Project" ADD COLUMN "address" TEXT;
ALTER TABLE "Project" ADD COLUMN "city" TEXT DEFAULT 'Mumbai';
ALTER TABLE "Project" ADD COLUMN "country" TEXT DEFAULT 'India';
ALTER TABLE "Project" ADD COLUMN "durationDays" INTEGER;
ALTER TABLE "Project" ADD COLUMN "pinCode" TEXT;
ALTER TABLE "Project" ADD COLUMN "siteArea" TEXT;
ALTER TABLE "Project" ADD COLUMN "siteInchargeId" TEXT;
ALTER TABLE "Project" ADD COLUMN "state" TEXT DEFAULT 'Maharashtra';
