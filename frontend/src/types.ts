// Mirrors the JSON event vocabulary emitted by the backend (and, before
// that, the macOS app's Sidecar) — one "type" field per event, same shape
// either way.

export interface LinkIssue {
  url: string;
  status: number | null;
  error: string | null;
  foundOn: string[];
}

export interface LinkSummary {
  pagesCrawled: number;
  linksChecked: number;
  broken: LinkIssue[];
  unverifiable: LinkIssue[];
}

export interface CertificateDetail {
  issuer: string | null;
  subject: string | null;
  validFrom: string | null;
  validTo: string | null;
  selfSigned: boolean;
  error: string | null;
}

export interface SecurityHeaderCheck {
  contentSecurityPolicy: boolean;
  xFrameOptions: boolean;
  xContentTypeOptions: boolean;
  strictTransportSecurity: boolean;
  referrerPolicy: boolean;
}

export interface SecurityCheckResult {
  httpsEnforced: boolean;
  httpsDetail: string | null;
  certValid: boolean;
  certDetail: CertificateDetail | null;
  mixedContent: string[];
  headers: SecurityHeaderCheck | null;
}

export interface MXRecord {
  priority: number;
  exchange: string;
}

export interface CAARecord {
  critical: number;
  issue?: string;
  issuewild?: string;
  iodef?: string;
}

export interface SOARecord {
  nsname: string;
  hostmaster: string;
  serial: number;
  refresh: number;
  retry: number;
  expire: number;
  minttl: number;
}

export interface DNSRecordSet {
  a: string[];
  aaaa: string[];
  cname: string[];
  mx: MXRecord[];
  txt: string[];
  ns: string[];
  caa: CAARecord[];
  soa: SOARecord | null;
}

export interface WhoisParsed {
  registrar: string | null;
  registrantName: string | null;
  registrantOrganization: string | null;
  registrantEmail: string | null;
  creationDate: string | null;
  expirationDate: string | null;
  updatedDate: string | null;
  nameServers: string[];
}

export interface WhoisResult {
  whoisServer: string;
  rawText: string;
  parsed: WhoisParsed;
}

export interface DetectedTracker {
  key: string;
  name: string;
  detectedId: string | null;
  scriptPath: string | null;
  likelySource: string | null;
}

export interface TrackingCheckResult {
  found: DetectedTracker[];
  loadError: string | null;
}

export interface SitemapCheckResult {
  sitemapFound: boolean;
  sitemapUrl: string | null;
  pageCount: number;
  urls: string[];
  truncated: boolean;
}

/** One SSE event. Fields are optional — each "type" populates a subset. */
export interface StreamEvent {
  type: string;
  url?: string;
  mode?: string;
  maxPages?: number;
  phase?: string;
  message?: string;

  // links
  visited?: number;
  queued?: number;
  checked?: number;
  total?: number;
  status?: number | null;
  error?: string | null;
  foundOn?: string[];
  links?: { pagesCrawled: number; linksChecked: number; broken: number; unverifiable: number };

  // security
  httpsEnforced?: boolean;
  httpsDetail?: string | null;
  certValid?: boolean;
  certDetail?: CertificateDetail | null;
  mixedContent?: string[];
  headers?: SecurityHeaderCheck | null;

  // dns
  records?: DNSRecordSet;
  whoisServer?: string;
  rawText?: string;
  parsed?: WhoisParsed;

  // tracking
  found?: DetectedTracker[];
  loadError?: string | null;

  // sitemap
  sitemapFound?: boolean;
  sitemapUrl?: string | null;
  pageCount?: number;
  urls?: string[];
  truncated?: boolean;

  exitCode?: number;
}

export interface HistoryEntry<TResult> {
  id: string;
  url: string;
  timestamp: string;
  passed: boolean;
  result: TResult | null;
  meta?: Record<string, unknown>;
}
