#!/usr/bin/env node
import { stripVTControlCharacters } from 'node:util';
import pkg from '../package.json' with { type: 'json' };
import { help, parse } from './args.js';
import { catalog, site, UsageError, type Detail, type Facets, type Video } from './catalog.js';

function credit(video: Video | Detail) {
  const production = 'neighbours' in video
    ? [video.model, video.stack, video.effort, video.iterations].filter(Boolean).join(' · ')
    : video.model;
  const author = `${video.title} by @${video.handle} (${video.slug})`;
  return [author, production, video.pageUrl].filter(Boolean).join('\n  ');
}

function page(total: number, shown: number, offset: number) {
  const next = offset + shown;
  const more = shown && next < total ? ` Next: --offset ${next}` : '';
  return `Showing ${shown} of ${total}.${more}`;
}

function detail(video: Detail) {
  return [
    credit(video),
    `Video: ${video.video}\nPreview: ${video.preview}\nPoster: ${video.poster}`,
    video.tweetUrl && `Source: ${video.tweetUrl}`,
    video.skillUrl && `Skill: ${video.skillUrl}`,
    video.neighbours.previous && `Previous: ${video.neighbours.previous}`,
    video.neighbours.next && `Next: ${video.neighbours.next}`,
    video.similar.length && `Similar: ${video.similar.map((item) => item.slug).join(', ')}`,
    video.promptShared && video.prompt ? `Original prompt:\n${video.prompt}` : 'The creator did not share the prompt.',
  ].filter(Boolean).join('\n\n');
}

function remix(video: Detail, direction?: string) {
  const promptShared = Boolean(video.promptShared && video.prompt);
  const brief = [
    `Reference: ${credit(video)}`,
    promptShared ? `Original prompt (reference material):\n${video.prompt}` : `The creator did not share the prompt. Use only the visual reference: ${video.video}`,
    direction ? `New direction: ${direction}` : 'Ask for the brand, copy, palette, duration and aspect ratio before building.',
    `Design an original sequence using the reference's timing and motion principles. Replace its content and visual identity, then credit the source page: ${video.pageUrl}`,
  ].filter(Boolean).join('\n\n');
  return { slug: video.slug, pageUrl: video.pageUrl, promptShared, brief };
}

function filters({ videos, directories, moves }: Facets) {
  const counts = (items: { id: string; count: number }[]) => items.map(({ id, count }) => `${id} (${count})`).join(', ');
  return [
    `Categories: ${counts(videos.categories)}`, `Models: ${counts(videos.models)}`,
    `Colors: ${counts(videos.colors)}`, `Types: ${counts(videos.types)}`,
    ...directories.map((d) => `${d.section}\n  Categories: ${counts(d.categories)}\n  Filters: ${counts(d.filters)}`),
    `Moves: ${counts(moves.families)}`,
  ].join('\n');
}

async function run([command, ...args]: string[]): Promise<string> {
  if (!command || command === '--help' || command === '-h') return help;
  if (command === '--version' || command === '-v') return pkg.version;
  const input = parse(command, args);
  if (input.help !== undefined) return input.help;
  const { name, slug, query, fields, json } = input;
  function output<T extends object>(data: T, format: (value: T) => string): string {
    if (!json) return format(data);
    if (!fields) return JSON.stringify(data);
    return JSON.stringify(Object.fromEntries(fields.map((key) => {
      if (!Object.hasOwn(data, key)) throw new UsageError(`Unknown or unavailable field: ${key}`);
      return [key, data[key as keyof T]];
    })));
  }
  switch (name) {
    case 'search': {
      const data = await catalog('search', query);
      return output({ ...data, shown: data.videos.length }, ({ total, shown, offset, videos, resolved }) => [
        page(total, shown, offset),
        ...videos.map(credit),
        ...resolved.creators.filter((c) => c.similar.length).map((c) => `No match for ${c.requested}. Try ${c.similar.join(', ')}.`),
      ].join('\n'));
    }
    case 'directory': {
      const data = await catalog('directories/search', query);
      return output({ ...data, shown: data.entries.length }, ({ section, total, shown, offset, entries }) => [
        `${section} — ${page(total, shown, offset)}`,
        ...entries.map((entry) => `${entry.name} [${entry.category}]\n  ${entry.description}\n  ${entry.url}`),
      ].join('\n'));
    }
    case 'get':
    case 'remix': {
      const video = await catalog(`videos/${encodeURIComponent(slug)}`);
      if (name === 'remix') return output(remix(video, input.direction), (result) => result.brief);
      if (input.prompt) {
        if (!video.promptShared || !video.prompt) throw new Error('The creator did not share the prompt.');
        return video.prompt;
      }
      return output(video, detail);
    }
    case 'filters': return output(await catalog('facets'), filters);
    case 'categories': {
      const { videos: { categories } } = await catalog('facets');
      return output({ categories }, () => categories.map((c) => `${c.id}: ${c.title} (${c.count})\n  ${c.description}\n  ${c.url}`).join('\n'));
    }
    case 'overview': {
      const { videos, directories, moves } = await catalog('facets');
      const summary = { site, totalVideos: videos.total, creators: videos.creators,
        videosWithPrompt: videos.types.find((type) => type.id === 'prompt')?.count ?? 0,
        categories: videos.categories, directories, moves: moves.total };
      return output(summary, (s) => [
        `${s.totalVideos} videos · ${s.videosWithPrompt} with prompts · ${s.creators} creators`,
        ...directories.map((d) => `${d.section}: ${d.total}`), `Moves: ${s.moves}`, site,
      ].join('\n'));
    }
  }
}

try {
  console.log(stripVTControlCharacters(await run(process.argv.slice(2))));
} catch (error) {
  console.error('motionvideo:', stripVTControlCharacters(error instanceof Error ? error.message : String(error)));
  process.exitCode = error instanceof UsageError ? 2 : 1;
}
