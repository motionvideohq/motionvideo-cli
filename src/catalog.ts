export class UsageError extends Error {}

export type Video = {
  slug: string;
  title: string;
  handle: string;
  pageUrl: string;
  model?: string;
  promptShared: boolean;
};

export type Detail = Video & {
  prompt?: string;
  stack?: string;
  effort?: string;
  iterations?: string;
  video: string;
  preview: string;
  poster: string;
  skillUrl?: string;
  tweetUrl?: string;
  neighbours: { previous?: string; next?: string };
  similar: { slug: string; title: string }[];
};

type Count = { id: string; count: number };
export type Facets = {
  videos: {
    total: number;
    creators: number;
    categories: (Count & { title: string; description: string; url: string })[];
    models: Count[];
    colors: Count[];
    types: Count[];
  };
  directories: { section: string; total: number; filters: Count[]; categories: Count[] }[];
  moves: { total: number; families: Count[] };
};

type Page = { total: number; limit: number; offset: number };
type Catalog = {
  search: Page & { videos: Video[]; resolved: { creators: { requested: string; similar: string[] }[] } };
  'directories/search': Page & {
    section: string;
    entries: { name: string; category: string; description: string; url: string }[];
  };
  facets: Facets;
  [path: `videos/${string}`]: Detail;
};

export const site = (process.env.MOTIONVIDEO_SITE_URL ?? 'https://motionvideo.xyz').replace(/\/+$/, '');

export async function catalog<K extends keyof Catalog>(path: K, query?: URLSearchParams): Promise<Catalog[K]> {
  if (!/^https?:\/\//i.test(site) || !URL.canParse(site) || /[?#]/.test(site)) {
    throw new UsageError('MOTIONVIDEO_SITE_URL must be an HTTP(S) base URL.');
  }
  const url = new URL(`${site}/api/catalog/${path}`);
  if (query) url.search = query.toString();
  const signal = AbortSignal.timeout(10_000);
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(url, { signal, headers: { accept: 'application/json', 'user-agent': 'motionvideo-cli' } });
    if (response.ok || response.status === 400 || response.status === 404) body = await response.json();
  } catch (error) {
    if (signal.aborted) throw new Error('Catalog request timed out after 10 seconds.');
    if (error instanceof SyntaxError) throw new Error('Catalog returned invalid JSON.');
    throw new Error(`Catalog temporarily unavailable: ${error instanceof Error ? error.message : error}`);
  }
  if (response.status === 400) {
    const invalid = body as { parameter: string; message: string; allowed?: string[] };
    const allowed = invalid.allowed?.length ? ` Allowed: ${invalid.allowed.join(', ')}.` : '';
    throw new UsageError(`${invalid.parameter}: ${invalid.message}${allowed}`);
  }
  if (response.status === 404 && path.startsWith('videos/')) {
    const missing = body as { duplicateOf?: string; suggestions?: { slug: string }[] };
    const alternatives = missing.suggestions?.map((item) => item.slug).join(', ');
    const hint = missing.duplicateOf ? `Duplicate of ${missing.duplicateOf}.` : alternatives ? `Try: ${alternatives}.` : 'Use motionvideo search to find a slug.';
    throw new Error(`No catalog video for ${path.slice(7)}. ${hint}`);
  }
  if (!response.ok) throw new Error(`Catalog temporarily unavailable (HTTP ${response.status}).`);
  return body as Catalog[K];
}
