-- Etapa 4 (I9′): migration ADITIVA.
--
-- Nenhuma coluna muda de tipo, nenhuma sai, e todo item que já existe continua
-- externalSource = 'manual', readOnly = false — isto é, exatamente como estava.
-- A unicidade de (userId, externalSource, externalId) tolera NULL em externalId:
-- no Postgres, NULLs não colidem entre si, então os itens manuais não brigam.

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "externalSource" TEXT NOT NULL DEFAULT 'manual',
ADD COLUMN     "readOnly" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Integration" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "token" TEXT,
    "options" JSONB NOT NULL DEFAULT '{}',
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Integration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Integration_token_key" ON "Integration"("token");

-- CreateIndex
CREATE INDEX "Integration_userId_idx" ON "Integration"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Integration_userId_kind_key" ON "Integration"("userId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "Task_userId_externalSource_externalId_key" ON "Task"("userId", "externalSource", "externalId");

-- AddForeignKey
ALTER TABLE "Integration" ADD CONSTRAINT "Integration_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

