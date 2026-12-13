import { parseArgs, type ParseArgsOptionsConfig } from 'node:util';
import { UsageError } from './catalog.js';

const common = {
  help: { type: 'boolean', short: 'h' },
  json: { type: 'boolean' },
  fields: { type: 'string' },
} as const;
const paging = {
  category: { type: 'string', short: 'c', multiple: true },
  sort: { type: 'string' },
  limit: { type: 'string', short: 'n' },
  offset: { type: 'string' },
} as const;
const options = {
  search: {
    ...paging,
    model: { type: 'string', multiple: true },
    creator: { type: 'string', multiple: true },
    color: { type: 'string', multiple: true },
    'color-match': { type: 'string' },
    type: { type: 'string' },
  },
  directory: { ...paging, section: { type: 'string', short: 's' }, filter: { type: 'string', multiple: true } },
  get: { prompt: { type: 'boolean' } },
  remix: { direction: { type: 'string', short: 'd' } },
  categories: {},
  overview: {},
  filters: {},
} as const satisfies Record<string, ParseArgsOptionsConfig>;

type Command = keyof typeof options;
const usage: Record<Command, string> = {
  search: 'search [words]      Find reference videos',
  get: 'get <slug>          Show the original prompt, media and credits',
  remix: 'remix <slug>        Prepare a credited brief, without rendering',
  categories: 'categories          List video categories and counts',
  directory: 'directory [words]   Browse tools, skills, creatives and extras',
  overview: 'overview            Summarize the public catalog',
  filters: 'filters             List available filters and counts',
};
const commands = Object.values(usage).join('\n  ');
const output = '  --json              Print structured data\n  --fields a,b        Select top-level fields as JSON\n  -h, --help          Show help';
export const help = `MotionVideo — public motion references and prompts

Usage: motionvideo <command> [options]

  ${commands}

${output}
  -v, --version       Print the CLI version

Try: motionvideo search "charts" --color blue -n 5
     motionvideo <command> --help`;

function commandHelp(command: Command) {
  const lines = [`motionvideo ${usage[command]}`, ''];
  if (command === 'search' || command === 'directory') {
    lines.push('  -c, --category ID   Filter by category',
      `  -n, --limit N       Page size (1–${command === 'search' ? '50, default 12' : '100, default 24'})`,
      '  --offset N          Skip N matches');
  }
  if (command === 'search') lines.push(`  --model NAME        Model or family, e.g. Gemini
  --creator HANDLE    Creator handle or display name
  --color NAME        Named color, e.g. teal
  --color-match MODE  any (default) or all
  --type TYPE         prompt or skill
  --sort ORDER        newest (default) or oldest`);
  if (command === 'directory') lines.push(`  -s, --section NAME  tools (default), skills, creatives, studios or extras
  --filter VALUE      Pricing, renderer, specialty or resource type
  --sort ORDER        Section sort, e.g. stars for skills`);
  if (command === 'get') lines.push('  --prompt            Print only the shared prompt as plain text');
  if (command === 'remix') lines.push('  -d, --direction TEXT  Brand, timing or format changes');
  lines.push(output);
  return lines.join('\n');
}

export function parse(command: string, args: string[]) {
  if (!Object.hasOwn(options, command)) throw new UsageError(`Unknown command: ${command}. Run motionvideo --help.`);
  const name = command as Command;
  const config: ParseArgsOptionsConfig = { ...common, ...options[name] };
  let parsed;
  try {
    parsed = parseArgs({ args, options: config, allowPositionals: true });
  } catch (error) {
    if (error instanceof TypeError) throw new UsageError(error.message);
    throw error;
  }
  const { values, positionals } = parsed;
  if (values.help) return { help: commandHelp(name) } as const;
  const fields = typeof values.fields === 'string' ? values.fields.split(',').map((key) => key.trim()) : undefined;
  if (fields?.includes('')) throw new UsageError('Provide comma-separated field names.');
  if (values.prompt && (values.json || fields)) throw new UsageError('--prompt cannot be combined with JSON output.');
  const slug = positionals[0] ?? '';
  if (name === 'get' || name === 'remix') {
    if (positionals.length !== 1 || !/^[\w-]+$/.test(slug)) throw new UsageError(`Usage: motionvideo ${name} <slug>`);
  } else if (name !== 'search' && name !== 'directory' && positionals.length) {
    throw new UsageError(`${name} takes no arguments.`);
  }
  const query = new URLSearchParams();
  if (name === 'search' || name === 'directory') {
    if (positionals.length) query.set('q', positionals.join(' '));
    const max = name === 'search' ? 50 : 100;
    for (const [key, value] of Object.entries(values)) {
      if (Object.hasOwn(common, key)) continue;
      for (const item of Array.isArray(value) ? value : [value]) {
        if (typeof item !== 'string' || !item.trim()) throw new UsageError(`Missing value for --${key}.`);
        if (key === 'limit' || key === 'offset') {
          const n = Number(item);
          if (!/^\d+$/.test(item) || !Number.isSafeInteger(n) || (key === 'limit' && (n < 1 || n > max))) {
            throw new UsageError(key === 'limit' ? `--limit must be an integer from 1 to ${max}.` : '--offset must be a nonnegative integer.');
          }
        }
        query.append(key === 'color-match' ? 'colorMatch' : key, item);
      }
    }
    if (name === 'directory') {
      if (!query.has('section')) query.set('section', 'tools');
      if (query.get('section') === 'studios') {
        query.set('section', 'creatives');
        if (!query.has('category')) query.set('category', 'Studio');
      }
    }
  }
  return { name, query, slug, fields, json: Boolean(values.json || fields), prompt: Boolean(values.prompt),
    direction: typeof values.direction === 'string' ? values.direction.trim() : undefined };
}
