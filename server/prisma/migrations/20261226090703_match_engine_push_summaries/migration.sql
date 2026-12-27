-- AlterTable
ALTER TABLE "Ball" ADD COLUMN     "batRuns" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "batter" TEXT,
ADD COLUMN     "bowler" TEXT,
ADD COLUMN     "commentaryBy" TEXT,
ADD COLUMN     "dismissal" TEXT,
ADD COLUMN     "extras" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "fielder" TEXT,
ADD COLUMN     "nonStriker" TEXT;

-- AlterTable
ALTER TABLE "Match" ADD COLUMN     "bowler" TEXT,
ADD COLUMN     "lastBallAt" TIMESTAMP(3),
ADD COLUMN     "nonStriker" TEXT,
ADD COLUMN     "result" TEXT,
ADD COLUMN     "striker" TEXT,
ADD COLUMN     "target" INTEGER;

-- AlterTable
ALTER TABLE "Prediction" ADD COLUMN     "void" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "tokenVersion" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "InningsSummary" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "innings" INTEGER NOT NULL,
    "headline" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "highlights" JSONB NOT NULL,
    "writtenBy" TEXT NOT NULL DEFAULT 'auto',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InningsSummary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InningsSummary_matchId_innings_key" ON "InningsSummary"("matchId", "innings");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "PushSubscription_userId_idx" ON "PushSubscription"("userId");

-- CreateIndex
CREATE INDEX "Ball_matchId_innings_over_idx" ON "Ball"("matchId", "innings", "over");

-- CreateIndex
CREATE INDEX "Prediction_matchId_settled_idx" ON "Prediction"("matchId", "settled");

-- AddForeignKey
ALTER TABLE "InningsSummary" ADD CONSTRAINT "InningsSummary_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
