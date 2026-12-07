// Re-export all server actions for backward compatibility
// This allows existing imports like `import { generateMindMapAction } from '@/app/actions'` to continue working
// NOTE: This is a regular module (no "use server"). Individual action files have "use server" directives.

// Core types and utilities (from client-safe module)
export {
  MAX_TOPIC_LENGTH,
  MAX_TEXT_LENGTH,
  MAX_IMAGE_DATA_URI_BYTES,
  IMAGE_DATA_URI_REGEX,
  normalizeDepth,
  toSafeActionError,
  apiCache,
  balanceCache,
  mapToMindMapData,
} from './core';

export type {
  AIActionOptions,
  MapToMindMapDataOptions,
  BalanceCacheEntry,
} from './core';

// Server actions that need "use server" (from core-actions)
export {
  checkPollenBalanceAction,
  resolveApiKey,
} from './core-actions';

export {
  // Generation actions
  generateMindMapAction,
  generateMindMapFromImageAction,
  generateMindMapFromPdfAction,
  generateMindMapFromTextAction,
  generateYouTubeMindMapAction,
  analyzeImageContentAction,
  generateMindMapFromWebsiteAction,
  generateComparisonMapAction,
} from './generation';

export type { GenerateMindMapFromImageInput } from './generation';

export {
  // Node actions
  explainNodeAction,
  explainWithExampleAction,
  synthesizeNodesAction,
  generateRelatedQuestionsAction,
  generateQuizAction,
  generateQuizDepthNodesAction,
  enrichNodeAction,
  enhanceImagePromptAction,
  generateThumbnailAction,
} from './nodes';

export {
  // Chat actions
  chatAction,
  summarizeChatAction,
  translateMindMapAction,
  summarizeTopicAction,
  generateTopicFAQsAction,
} from './chat';

export {
  // Admin actions
  logAdminActivityAction,
  adminDeleteUserAction,
  syncUserStatisticsAction,
  recomputePlatformStatsAction,
  recomputeAllUserProfilesAction,
  adminGetUsersAction,
  adminGetUserDetailAction,
  adminGetActivityLogAction,
  adminGetStatsAction,
  adminGetFeedbackAction,
  adminUpdateFeedbackAction,
  adminGetAITelemetryAction,
} from './admin';

export {
  // Utility actions
  awardPointsAction,
  categorizeMindMapAction,
  suggestRelatedTopicsAction,
  removeFromCommunityAction,
  publishMindMapAction,
  forkCommunityMapAction,
  searchUserKnowledge,
} from './utility';

export {
  // Website extraction
  extractWebsiteContent,
} from './website';

export {
  // Search context
  generateSearchContext,
} from './generateSearchContext';

export {
  // Feedback
  submitFeedbackAction,
  getFeedbackAction,
  updateFeedbackAction,
} from './feedback';

export {
  // Enrich node
  enrichNodeAction as enrichNodeActionLegacy,
} from './enrich-node';

export {
  // Community (legacy exports)
  categorizeMindMapAction as categorizeMindMapActionLegacy,
  suggestRelatedTopicsAction as suggestRelatedTopicsActionLegacy,
  removeFromCommunityAction as removeFromCommunityActionLegacy,
  publishMindMapAction as publishMindMapActionLegacy,
  forkCommunityMapAction as forkCommunityMapActionLegacy,
} from './community';

export {
  // Award points (legacy)
  awardPointsAction as awardPointsActionLegacy,
} from './award-points';

export {
  // Learning actions
  getDailyLearningPlanAction,
  getConceptMasteryCardAction,
  getUnifiedReviewQueueAction,
  completeCardReviewAction,
  verifyReviewSubmissionAction,
  getMapMasteryOverlayAction,
} from './learning-actions';

export {
  // Knowledge search
  searchUserKnowledge as searchUserKnowledgeLegacy,
} from './knowledge-search';