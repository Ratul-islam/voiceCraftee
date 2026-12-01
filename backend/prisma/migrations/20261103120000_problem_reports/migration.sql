-- Listeners can report something the AI made from inside the app (Play's AI-generated content policy)
-- CreateTable
CREATE TABLE "problem_reports" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "documentId" TEXT,
    "chunkIndex" INTEGER,
    "voiceId" TEXT,
    "text" TEXT,
    "reason" TEXT NOT NULL,
    "note" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "problem_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "problem_reports_resolvedAt_createdAt_idx" ON "problem_reports"("resolvedAt", "createdAt");

-- CreateIndex
CREATE INDEX "problem_reports_userId_idx" ON "problem_reports"("userId");

-- CreateIndex
CREATE INDEX "problem_reports_documentId_idx" ON "problem_reports"("documentId");

-- AddForeignKey
ALTER TABLE "problem_reports" ADD CONSTRAINT "problem_reports_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "problem_reports" ADD CONSTRAINT "problem_reports_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;
