-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "code" TEXT,
ADD COLUMN     "paidCUP" DOUBLE PRECISION;

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_code_key" ON "Appointment"("code");


-- DropIndex
DROP INDEX "Client_businessId_phone_idx";

-- CreateIndex
CREATE UNIQUE INDEX "Client_businessId_phone_key" ON "Client"("businessId", "phone");
