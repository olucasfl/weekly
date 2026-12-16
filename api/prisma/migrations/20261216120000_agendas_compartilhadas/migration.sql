-- Agendas compartilhadas (Fase 0). ADITIVA: só tabelas novas e colunas com default.
-- Todo item existente fica inPersonal = true, ou seja, nada muda para quem já usa.
-- Escrita à mão a partir de 'prisma migrate diff' (o DATABASE_URL do repo é o de produção).

-- CreateEnum
CREATE TYPE "AgendaRole" AS ENUM ('VIEW', 'PARTICIPATE', 'EDIT_ALL', 'ADMIN');

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "inPersonal" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Task" ADD COLUMN     "archivedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Completion" ADD COLUMN     "doneAt" TIMESTAMP(3),
ADD COLUMN     "doneById" TEXT;

-- AlterTable
ALTER TABLE "Goal" ADD COLUMN     "agendaId" TEXT;

-- CreateTable
CREATE TABLE "Agenda" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Agenda_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgendaMember" (
    "id" TEXT NOT NULL,
    "agendaId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "AgendaRole" NOT NULL DEFAULT 'VIEW',
    "notify" BOOLEAN NOT NULL DEFAULT true,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgendaMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgendaInvite" (
    "id" TEXT NOT NULL,
    "agendaId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgendaInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskAgenda" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "agendaId" TEXT NOT NULL,

    CONSTRAINT "TaskAgenda_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgendaLog" (
    "id" TEXT NOT NULL,
    "agendaId" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "via" TEXT NOT NULL DEFAULT 'app',
    "action" TEXT NOT NULL,
    "taskId" TEXT,
    "goalId" TEXT,
    "targetUserId" TEXT,
    "summary" TEXT NOT NULL,
    "changes" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgendaLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgendaMember_userId_idx" ON "AgendaMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AgendaMember_agendaId_userId_key" ON "AgendaMember"("agendaId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "AgendaInvite_agendaId_key" ON "AgendaInvite"("agendaId");

-- CreateIndex
CREATE UNIQUE INDEX "AgendaInvite_code_key" ON "AgendaInvite"("code");

-- CreateIndex
CREATE INDEX "TaskAgenda_agendaId_idx" ON "TaskAgenda"("agendaId");

-- CreateIndex
CREATE UNIQUE INDEX "TaskAgenda_taskId_agendaId_key" ON "TaskAgenda"("taskId", "agendaId");

-- CreateIndex
CREATE INDEX "AgendaLog_agendaId_createdAt_idx" ON "AgendaLog"("agendaId", "createdAt");

-- CreateIndex
CREATE INDEX "Goal_agendaId_idx" ON "Goal"("agendaId");

-- AddForeignKey
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_agendaId_fkey" FOREIGN KEY ("agendaId") REFERENCES "Agenda"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Agenda" ADD CONSTRAINT "Agenda_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgendaMember" ADD CONSTRAINT "AgendaMember_agendaId_fkey" FOREIGN KEY ("agendaId") REFERENCES "Agenda"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgendaMember" ADD CONSTRAINT "AgendaMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgendaInvite" ADD CONSTRAINT "AgendaInvite_agendaId_fkey" FOREIGN KEY ("agendaId") REFERENCES "Agenda"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskAgenda" ADD CONSTRAINT "TaskAgenda_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskAgenda" ADD CONSTRAINT "TaskAgenda_agendaId_fkey" FOREIGN KEY ("agendaId") REFERENCES "Agenda"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgendaLog" ADD CONSTRAINT "AgendaLog_agendaId_fkey" FOREIGN KEY ("agendaId") REFERENCES "Agenda"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgendaLog" ADD CONSTRAINT "AgendaLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
