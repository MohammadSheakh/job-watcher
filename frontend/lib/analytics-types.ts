import { companyActions } from './company-intelligence';

export interface AnalyticsSummaryMetrics {
  totalCompanies: number;
  approvedCompanies: number;
  pendingCompanies: number;
  rejectedCompanies: number;
  activeCompanies: number;
  monitorReadyCompanies: number;
  monitorReadyHealthy: number;
  monitorReadyQuarantined: number;
  monitorReadyWithOpenJobs: number;
  neverCrawledMonitorReady: number;
  companiesOtherOnlyOrUncategorized: number;
  totalJobs: number;
  openJobs: number;
  closedJobs: number;
  staleOpenJobs7d: number;
  staleOpenJobs14d: number;
  expiredDeadlineOpenJobs: number;
  missingDeadlineOpenJobs: number;
  missingApplicationUrlOpenJobs: number;
  openJobsWithDirectCategory: number;
  openJobsCompanyInheritedOnly: number;
  openJobsUncategorized: number;
  windowCrawlRuns: number;
  windowCrawlSuccess: number;
  windowCrawlFailures: number;
  windowUniqueCompaniesCrawled: number;
  windowZeroJobSuccessRuns: number;
}

export interface ActionPipelineRow {
  action: string;
  totalCompanies: number;
  activeCompanies: number;
  approvedCompanies: number;
  pendingCompanies: number;
  crawlFailedCompanies: number;
  needsManualReview: number;
  needsEnrichment: number;
  neverCrawled: number;
  companiesWithOpenJobs: number;
  openJobs: number;
  closedJobs: number;
}

export interface HygieneAuditRow {
  key: string;
  label: string;
  group: 'readiness' | 'risk';
  count: number;
  total: number;
  ratePct: number;
  filterHref: string;
}

export interface ConcentrationCompanyRow {
  companyId: string;
  companyName: string;
  recommendedAction: string;
  crawlFailed: boolean;
  openJobs: number;
  closedJobs: number;
  shareOfOpenJobsPct: number;
  cumulativeSharePct: number;
  lastCheckedAt: string | null;
}

export interface HiringConcentrationMetrics {
  companiesWithOpenJobs: number;
  zeroOpenJobMonitorReadyCount: number;
  top5SharePct: number;
  top10SharePct: number;
  topCompanies: ConcentrationCompanyRow[];
}

export interface WorkModeDistributionRow {
  workMode: string;
  openJobs: number;
  closedJobs: number;
  totalJobs: number;
}

export interface JobCompletenessMetrics {
  openJobsWithSkills: number;
  openJobsWithExperience: number;
  openJobsWithLocation: number;
  openJobsWithDeadline: number;
  openJobsWithApplicationUrl: number;
  openJobsWithWorkMode: number;
  workModes: WorkModeDistributionRow[];
}

export interface AdminAnalyticsOverview {
  generatedAt: string;
  windowDays: number;
  summary: AnalyticsSummaryMetrics;
  actionPipeline: ActionPipelineRow[];
  companyHygiene: HygieneAuditRow[];
  hiringConcentration: HiringConcentrationMetrics;
  jobReadiness: JobCompletenessMetrics;
}

const ACTION_LABEL_MAP = new Map<string, string>(
  companyActions.map(([code, label]) => [code, label]),
);

export function formatRecommendedAction(action: string): string {
  if (action === 'UNASSIGNED') return 'Unassigned';
  return ACTION_LABEL_MAP.get(action) ?? action.replaceAll('_', ' ');
}

export function calcPct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

export function formatInt(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

export type CategoryDimension = 'technology' | 'domain' | 'sector' | 'other';
export type MatchScopeMode = 'all' | 'job' | 'company';
export type JobStatusFilter = 'OPEN' | 'CLOSED' | 'ALL';

export interface MatchScopeBreakdown {
  totalJobs: number;
  scopeAllJobs: number;
  scopeJobOnlyJobs: number;
  scopeCompanyOnlyJobs: number;
  directOnlyJobs: number;
  bothVerifiedJobs: number;
  companyInheritedOnlyJobs: number;
  uncategorizedJobs: number;
}

export interface DimensionScopeRow {
  dimension: 'technology' | 'domain' | 'sector';
  totalJobs: number;
  scopeAllJobs: number;
  scopeJobOnlyJobs: number;
  scopeCompanyOnlyJobs: number;
  directOnlyJobs: number;
  bothVerifiedJobs: number;
  companyInheritedOnlyJobs: number;
  uncoveredJobs: number;
}

export interface CategoryAttributionRow {
  categoryId: string;
  name: string;
  type: CategoryDimension;
  totalCompanies: number;
  monitorReadyCompanies: number;
  companiesWithJobs: number;
  scopeAllJobs: number;
  scopeJobOnlyJobs: number;
  scopeCompanyOnlyJobs: number;
  directOnlyJobs: number;
  bothVerifiedJobs: number;
  companyInheritedOnlyJobs: number;
  titleTaggedJobs: number;
  skillsTaggedJobs: number;
  descriptionTaggedJobs: number;
}

export interface ClassificationSourceRow {
  source: string;
  count: number;
}

export interface TechDomainPair {
  technology: string;
  domain: string;
  directCount: number;
  allScopeCount: number;
}

export interface TechDomainMatrix {
  technologies: string[];
  domains: string[];
  pairs: TechDomainPair[];
}

export interface AdminTaxonomyAnalytics {
  generatedAt: string;
  jobStatus: JobStatusFilter;
  scopeSummary: MatchScopeBreakdown;
  dimensionScopes: DimensionScopeRow[];
  categories: CategoryAttributionRow[];
  jobSignalSources: ClassificationSourceRow[];
  companySignalSources: ClassificationSourceRow[];
  techDomainMatrix: TechDomainMatrix;
}

export interface CrawlerSummaryMetrics {
  totalRuns: number;
  successRuns: number;
  failedRuns: number;
  productiveRuns: number;
  zeroJobSuccessRuns: number;
  totalJobsFound: number;
  totalJobsCreated: number;
  totalJobsUpdated: number;
  uniqueCompaniesAttempted: number;
  uniqueCompaniesWithJobs: number;
  avgDurationMs: number | null;
  p50DurationMs: number | null;
  p90DurationMs: number | null;
  p99DurationMs: number | null;
  telemetryMissingCount: number;
  quarantinedCompanies: number;
}

export interface CrawlerDailyPoint {
  date: string;
  totalRuns: number;
  successRuns: number;
  failedRuns: number;
  zeroJobSuccessRuns: number;
  jobsFound: number;
  jobsCreated: number;
  jobsUpdated: number;
  avgDurationMs: number | null;
}

export interface CrawlerEngineRow {
  crawlerType: string;
  totalRuns: number;
  successRuns: number;
  failedRuns: number;
  zeroJobSuccessRuns: number;
  jobsFound: number;
  jobsCreated: number;
  jobsUpdated: number;
  p50DurationMs: number | null;
  p90DurationMs: number | null;
  p99DurationMs: number | null;
}

export interface FailureBucketRow {
  category: string;
  count: number;
}

export interface HttpStatusRow {
  statusLabel: string;
  successCount: number;
  failureCount: number;
  totalCount: number;
}

export interface ActionTakenRow {
  actionTaken: string;
  count: number;
}

export interface RepeatOffenderCompanyRow {
  companyId: string;
  companyName: string;
  recommendedAction: string;
  crawlFailed: boolean;
  crawlFailureCount: number;
  windowFailures: number;
  openJobs: number;
  lastCrawlFailedAt: string | null;
  lastCheckedAt: string | null;
  lastCrawlError: string | null;
}

export interface AdminCrawlerAnalytics {
  generatedAt: string;
  windowDays: number;
  summary: CrawlerSummaryMetrics;
  dailySeries: CrawlerDailyPoint[];
  engines: CrawlerEngineRow[];
  failureTaxonomy: FailureBucketRow[];
  httpStatuses: HttpStatusRow[];
  actionTakenBreakdown: ActionTakenRow[];
  repeatOffenders: RepeatOffenderCompanyRow[];
}

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export interface CandidateSummaryMetrics {
  totalCandidates: number;
  approvedActiveCandidates: number;
  pendingCandidates: number;
  rejectedCandidates: number;
  inactiveCandidates: number;
  mustChangePasswordCount: number;
  googleLinkedCount: number;
  passwordConfiguredCount: number;
  candidatesWithSkills: number;
  candidatesWithPreferences: number;
  candidatesWithNotifications: number;
  avgMinimumMatchScore: number | null;
  windowNotifications: number;
  allTimeNotifications: number;
  uniqueCandidatesNotified: number;
  uniqueJobsNotified: number;
  avgMatchScore: number | null;
  p50MatchScore: number | null;
  p90MatchScore: number | null;
  unscoredNotifications: number;
  totalSearchRuns: number;
  successfulSearchRuns: number;
  failedSearchRuns: number;
  zeroMatchSearchRuns: number;
}

export interface MatchScoreBucketRow {
  bucket: string;
  count: number;
}

export interface SupplyDemandGapRow {
  categoryId: string;
  name: string;
  type: CategoryDimension;
  preferredByCandidates: number;
  excludedByCandidates: number;
  openJobsScopeAll: number;
  openJobsDirectOnly: number;
  companiesTagged: number;
}

export interface WorkModeAlignmentRow {
  workMode: string;
  candidatesPreferring: number;
  openJobsOffering: number;
}

export interface PipelineStateRow {
  status: string;
  totalEntries: number;
  uniqueCandidates: number;
  uniqueCompanies: number;
  totalReapplies: number;
}

export interface CompanySentimentRow {
  companyId: string;
  companyName: string;
  planningCount: number;
  appliedCount: number;
  excludedCount: number;
}

export interface QuickSearchModeRow {
  mode: string;
  totalRuns: number;
  successfulRuns: number;
  zeroMatchRuns: number;
  companiesChecked: number;
  jobsFound: number;
  matchesFound: number;
}

export interface AdminDemandAnalytics {
  generatedAt: string;
  windowDays: number;
  summary: CandidateSummaryMetrics;
  matchScoreHistogram: MatchScoreBucketRow[];
  supplyDemandGaps: SupplyDemandGapRow[];
  workModeAlignment: WorkModeAlignmentRow[];
  pipelineStates: PipelineStateRow[];
  companySentiment: CompanySentimentRow[];
  quickSearchModes: QuickSearchModeRow[];
}
