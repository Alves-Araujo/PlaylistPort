-- CreateEnum
CREATE TYPE "Platform" AS ENUM ('SPOTIFY', 'YOUTUBE', 'APPLE_MUSIC', 'DEEZER', 'TIDAL', 'AMAZON_MUSIC');

-- CreateEnum
CREATE TYPE "ConnectionStatus" AS ENUM ('ACTIVE', 'REAUTH_REQUIRED', 'REVOKED');

-- CreateEnum
CREATE TYPE "Visibility" AS ENUM ('PUBLIC', 'UNLISTED', 'PRIVATE');

-- CreateEnum
CREATE TYPE "MigrationStatus" AS ENUM ('QUEUED', 'RUNNING', 'WAITING_QUOTA', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MigrationItemStatus" AS ENUM ('PENDING', 'MATCHED', 'ADDED', 'ALREADY_PRESENT', 'NEEDS_REVIEW', 'NOT_FOUND', 'SKIPPED', 'FAILED');

-- CreateEnum
CREATE TYPE "MatchMethod" AS ENUM ('CACHE', 'ISRC', 'METADATA', 'AI', 'USER');

-- CreateEnum
CREATE TYPE "MappingStatus" AS ENUM ('AUTO', 'CONFIRMED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PlaylistTargetMode" AS ENUM ('NEW', 'EXISTING');

-- CreateEnum
CREATE TYPE "SyncStatus" AS ENUM ('ACTIVE', 'PAUSED', 'ERROR');

-- CreateEnum
CREATE TYPE "SyncDirection" AS ENUM ('BIDIRECTIONAL', 'A_TO_B', 'B_TO_A');

-- CreateEnum
CREATE TYPE "SyncItemState" AS ENUM ('LINKED', 'PENDING_MATCH', 'UNMATCHED', 'REMOVED');

-- CreateEnum
CREATE TYPE "SyncSide" AS ENUM ('A', 'B');

-- CreateEnum
CREATE TYPE "SyncEventType" AS ENUM ('ADD', 'REMOVE', 'LINK', 'UNMATCHED', 'ERROR');

-- CreateEnum
CREATE TYPE "SyncEventStatus" AS ENUM ('PENDING', 'APPLIED', 'FAILED', 'SKIPPED', 'ABANDONED');

-- CreateEnum
CREATE TYPE "Actor" AS ENUM ('USER', 'SYSTEM');

-- CreateEnum
CREATE TYPE "SyncRunStatus" AS ENUM ('RUNNING', 'COMPLETED', 'SKIPPED', 'PARTIAL', 'FAILED');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('MIGRATION_COMPLETED', 'MIGRATION_NEEDS_REVIEW', 'MIGRATION_PAUSED', 'MIGRATION_FAILED', 'SYNC_ERROR', 'CONNECTION_REAUTH');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "avatarUrl" TEXT,
    "autoAcceptThreshold" INTEGER NOT NULL DEFAULT 75,
    "aiAssistEnabled" BOOLEAN NOT NULL DEFAULT false,
    "isSandbox" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformConnection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "externalAccountId" TEXT NOT NULL,
    "platformUserId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "avatarUrl" TEXT,
    "scopes" TEXT[],
    "accessTokenEnc" TEXT,
    "refreshTokenEnc" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "status" "ConnectionStatus" NOT NULL DEFAULT 'ACTIVE',
    "isSandbox" BOOLEAN NOT NULL DEFAULT false,
    "sandboxState" JSONB,
    "lastError" TEXT,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Playlist" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "imageUrl" TEXT,
    "trackCount" INTEGER NOT NULL,
    "visibility" "Visibility" NOT NULL,
    "isOwner" BOOLEAN NOT NULL,
    "canEdit" BOOLEAN NOT NULL,
    "canReadItems" BOOLEAN NOT NULL,
    "snapshotToken" TEXT,
    "url" TEXT,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Playlist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Track" (
    "id" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "uri" TEXT,
    "title" TEXT NOT NULL,
    "artists" TEXT[],
    "album" TEXT,
    "durationMs" INTEGER,
    "isrc" TEXT,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Track_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrackMapping" (
    "id" TEXT NOT NULL,
    "sourceTrackId" TEXT NOT NULL,
    "targetTrackId" TEXT NOT NULL,
    "targetPlatform" "Platform" NOT NULL,
    "scope" TEXT NOT NULL,
    "userId" TEXT,
    "score" INTEGER NOT NULL,
    "method" "MatchMethod" NOT NULL,
    "status" "MappingStatus" NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrackMapping_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MigrationJob" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sourceConnectionId" TEXT,
    "targetConnectionId" TEXT,
    "sourcePlatform" "Platform" NOT NULL,
    "targetPlatform" "Platform" NOT NULL,
    "sourcePlaylistId" TEXT NOT NULL,
    "sourcePlaylistName" TEXT NOT NULL,
    "targetMode" "PlaylistTargetMode" NOT NULL,
    "targetPlaylistId" TEXT,
    "targetPlaylistName" TEXT NOT NULL,
    "targetDescription" TEXT,
    "targetVisibility" "Visibility" NOT NULL DEFAULT 'PRIVATE',
    "status" "MigrationStatus" NOT NULL DEFAULT 'QUEUED',
    "totalTracks" INTEGER NOT NULL DEFAULT 0,
    "processedTracks" INTEGER NOT NULL DEFAULT 0,
    "addedTracks" INTEGER NOT NULL DEFAULT 0,
    "alternativeMatches" INTEGER NOT NULL DEFAULT 0,
    "alreadyPresent" INTEGER NOT NULL DEFAULT 0,
    "needsReview" INTEGER NOT NULL DEFAULT 0,
    "notFound" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "failed" INTEGER NOT NULL DEFAULT 0,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "resumeAt" TIMESTAMP(3),
    "runCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MigrationJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MigrationItem" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "sourceExternalId" TEXT,
    "sourceTrack" JSONB NOT NULL,
    "status" "MigrationItemStatus" NOT NULL DEFAULT 'PENDING',
    "matchScore" INTEGER,
    "matchMethod" "MatchMethod",
    "targetExternalId" TEXT,
    "targetTrack" JSONB,
    "targetItemRef" TEXT,
    "candidates" JSONB,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MigrationItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlaylistSync" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "connectionAId" TEXT NOT NULL,
    "platformA" "Platform" NOT NULL,
    "playlistAId" TEXT NOT NULL,
    "playlistAName" TEXT NOT NULL,
    "connectionBId" TEXT NOT NULL,
    "platformB" "Platform" NOT NULL,
    "playlistBId" TEXT NOT NULL,
    "playlistBName" TEXT NOT NULL,
    "direction" "SyncDirection" NOT NULL DEFAULT 'BIDIRECTIONAL',
    "status" "SyncStatus" NOT NULL DEFAULT 'ACTIVE',
    "propagateRemovals" BOOLEAN NOT NULL DEFAULT true,
    "intervalMinutes" INTEGER NOT NULL,
    "snapshotTokenA" TEXT,
    "snapshotTokenB" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    "nextRunAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastErrorCode" TEXT,
    "lastError" TEXT,
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlaylistSync_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyncItem" (
    "id" TEXT NOT NULL,
    "syncId" TEXT NOT NULL,
    "state" "SyncItemState" NOT NULL,
    "origin" "SyncSide" NOT NULL,
    "keyA" TEXT,
    "refA" TEXT,
    "presentA" BOOLEAN NOT NULL DEFAULT false,
    "trackA" JSONB,
    "keyB" TEXT,
    "refB" TEXT,
    "presentB" BOOLEAN NOT NULL DEFAULT false,
    "trackB" JSONB,
    "generation" INTEGER NOT NULL DEFAULT 0,
    "matchScore" INTEGER,
    "matchAttempts" INTEGER NOT NULL DEFAULT 0,
    "nextMatchAttemptAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SyncItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyncEvent" (
    "id" TEXT NOT NULL,
    "syncId" TEXT NOT NULL,
    "historyId" TEXT,
    "syncItemId" TEXT,
    "type" "SyncEventType" NOT NULL,
    "status" "SyncEventStatus" NOT NULL,
    "actor" "Actor" NOT NULL,
    "side" "SyncSide",
    "idempotencyKey" TEXT,
    "trackLabel" TEXT,
    "targetKey" TEXT,
    "detail" JSONB,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SyncEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyncHistory" (
    "id" TEXT NOT NULL,
    "syncId" TEXT NOT NULL,
    "status" "SyncRunStatus" NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "fetchedA" BOOLEAN NOT NULL DEFAULT false,
    "fetchedB" BOOLEAN NOT NULL DEFAULT false,
    "addedToA" INTEGER NOT NULL DEFAULT 0,
    "addedToB" INTEGER NOT NULL DEFAULT 0,
    "removedFromA" INTEGER NOT NULL DEFAULT 0,
    "removedFromB" INTEGER NOT NULL DEFAULT 0,
    "linked" INTEGER NOT NULL DEFAULT 0,
    "unmatched" INTEGER NOT NULL DEFAULT 0,
    "errors" INTEGER NOT NULL DEFAULT 0,
    "errorCode" TEXT,
    "errorMessage" TEXT,

    CONSTRAINT "SyncHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiQuotaUsage" (
    "id" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "bucket" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "units" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApiQuotaUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "href" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformConnection_userId_platform_key" ON "PlatformConnection"("userId", "platform");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformConnection_platform_externalAccountId_isSandbox_key" ON "PlatformConnection"("platform", "externalAccountId", "isSandbox");

-- CreateIndex
CREATE UNIQUE INDEX "Playlist_connectionId_externalId_key" ON "Playlist"("connectionId", "externalId");

-- CreateIndex
CREATE INDEX "Track_isrc_idx" ON "Track"("isrc");

-- CreateIndex
CREATE INDEX "Track_platform_fetchedAt_idx" ON "Track"("platform", "fetchedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Track_platform_externalId_key" ON "Track"("platform", "externalId");

-- CreateIndex
CREATE INDEX "TrackMapping_expiresAt_idx" ON "TrackMapping"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "TrackMapping_sourceTrackId_targetPlatform_scope_key" ON "TrackMapping"("sourceTrackId", "targetPlatform", "scope");

-- CreateIndex
CREATE INDEX "MigrationJob_userId_createdAt_idx" ON "MigrationJob"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "MigrationJob_status_idx" ON "MigrationJob"("status");

-- CreateIndex
CREATE INDEX "MigrationItem_jobId_status_idx" ON "MigrationItem"("jobId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "MigrationItem_jobId_position_key" ON "MigrationItem"("jobId", "position");

-- CreateIndex
CREATE INDEX "PlaylistSync_status_nextRunAt_idx" ON "PlaylistSync"("status", "nextRunAt");

-- CreateIndex
CREATE INDEX "PlaylistSync_userId_idx" ON "PlaylistSync"("userId");

-- CreateIndex
CREATE INDEX "SyncItem_syncId_idx" ON "SyncItem"("syncId");

-- CreateIndex
CREATE INDEX "SyncItem_syncId_keyA_idx" ON "SyncItem"("syncId", "keyA");

-- CreateIndex
CREATE INDEX "SyncItem_syncId_keyB_idx" ON "SyncItem"("syncId", "keyB");

-- CreateIndex
CREATE UNIQUE INDEX "SyncEvent_idempotencyKey_key" ON "SyncEvent"("idempotencyKey");

-- CreateIndex
CREATE INDEX "SyncEvent_syncId_createdAt_idx" ON "SyncEvent"("syncId", "createdAt");

-- CreateIndex
CREATE INDEX "SyncEvent_syncId_status_idx" ON "SyncEvent"("syncId", "status");

-- CreateIndex
CREATE INDEX "SyncHistory_syncId_startedAt_idx" ON "SyncHistory"("syncId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ApiQuotaUsage_platform_bucket_day_key" ON "ApiQuotaUsage"("platform", "bucket", "day");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformConnection" ADD CONSTRAINT "PlatformConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Playlist" ADD CONSTRAINT "Playlist_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "PlatformConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackMapping" ADD CONSTRAINT "TrackMapping_sourceTrackId_fkey" FOREIGN KEY ("sourceTrackId") REFERENCES "Track"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackMapping" ADD CONSTRAINT "TrackMapping_targetTrackId_fkey" FOREIGN KEY ("targetTrackId") REFERENCES "Track"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackMapping" ADD CONSTRAINT "TrackMapping_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MigrationJob" ADD CONSTRAINT "MigrationJob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MigrationJob" ADD CONSTRAINT "MigrationJob_sourceConnectionId_fkey" FOREIGN KEY ("sourceConnectionId") REFERENCES "PlatformConnection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MigrationJob" ADD CONSTRAINT "MigrationJob_targetConnectionId_fkey" FOREIGN KEY ("targetConnectionId") REFERENCES "PlatformConnection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MigrationItem" ADD CONSTRAINT "MigrationItem_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "MigrationJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlaylistSync" ADD CONSTRAINT "PlaylistSync_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlaylistSync" ADD CONSTRAINT "PlaylistSync_connectionAId_fkey" FOREIGN KEY ("connectionAId") REFERENCES "PlatformConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlaylistSync" ADD CONSTRAINT "PlaylistSync_connectionBId_fkey" FOREIGN KEY ("connectionBId") REFERENCES "PlatformConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyncItem" ADD CONSTRAINT "SyncItem_syncId_fkey" FOREIGN KEY ("syncId") REFERENCES "PlaylistSync"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyncEvent" ADD CONSTRAINT "SyncEvent_syncId_fkey" FOREIGN KEY ("syncId") REFERENCES "PlaylistSync"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyncEvent" ADD CONSTRAINT "SyncEvent_historyId_fkey" FOREIGN KEY ("historyId") REFERENCES "SyncHistory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyncHistory" ADD CONSTRAINT "SyncHistory_syncId_fkey" FOREIGN KEY ("syncId") REFERENCES "PlaylistSync"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
