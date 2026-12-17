/**
 * Browser-safe subset of @disklizard/core. Scanner, CLI, worker, and native
 * modules remain desktop/Node entry points; this export contains only shared
 * types, path safety, and developer-artifact classification.
 */
export type {
  CloneEvidence,
  CloneAccounting,
  CloneMetadataCapability,
  SharedStorageEvidence,
  DeveloperArtifactEcosystem,
  DeveloperArtifactKind,
  DeveloperArtifactConfidence,
  DeveloperArtifactCleanupReadiness,
  DeveloperArtifactDirectoryIdentity,
  DeveloperArtifact,
  DeveloperArtifactInventory,
  DeveloperArtifactInventoryStatus,
  DeveloperArtifactInventoryOptions,
  DriveFacts,
  DiskNode,
  DriveInfo,
  ApfsSnapshotEvidence,
  ScanProgress,
  ScanDiscovery,
  ScanOptions,
  ScanIssueSummary,
  Crumb,
} from "./types"
export { canDeletePath, deletionBlockReason, type DiskPlatform } from "./safety"
export {
  DEVELOPER_ARTIFACT_EVIDENCE_NAMES,
  DEVELOPER_PROJECT_MARKER_NAMES,
  classifyDeveloperArtifact,
  developerProjectMarkers,
  normalizeDeveloperArtifactInventoryOptions,
  type DeveloperArtifactClassification,
} from "./developer-artifacts"
export {
  DEFAULT_SQLITE_MIN_BYTES,
  DEFAULT_SQLITE_VACUUM_MIN_BYTES,
  analyzeCleanupInsights,
  maintenanceCommandForPath,
  maintenanceCommandsForPaths,
  type CleanupInsight,
  type CleanupInsightKind,
  type CleanupInsightsOptions,
  type CleanupInsightsReport,
  type MaintenanceCommandId,
  type MaintenanceCommandRequest,
  type MaintenanceCommandSuggestion,
} from "./cleanup-insights"
