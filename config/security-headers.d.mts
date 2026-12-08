type Opts = { supabaseUrl?: string; isProd?: boolean; reportOnly?: boolean };
type Header = { key: string; value: string };
export function buildCsp(opts?: Opts): string;
export function buildSecurityHeaders(opts?: Opts): Header[];
export function buildHeaderRules(opts?: Opts): { source: string; headers: Header[] }[];
