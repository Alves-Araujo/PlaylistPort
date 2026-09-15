-- CreateEnum
CREATE TYPE "MigrationReviewMode" AS ENUM ('REVIEW', 'AUTO_ACCEPT');

-- AlterTable
ALTER TABLE "MigrationJob" ADD COLUMN     "reviewMode" "MigrationReviewMode" NOT NULL DEFAULT 'REVIEW';
