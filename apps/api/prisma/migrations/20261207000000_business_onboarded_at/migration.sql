-- AlterTable: marca cuándo el negocio completó el onboarding (null = pendiente)
ALTER TABLE "Business" ADD COLUMN "onboardedAt" TIMESTAMP(3);
