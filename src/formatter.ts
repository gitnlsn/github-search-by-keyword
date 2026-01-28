import type { ScoredUser, OutputFormat } from './types.js';

export function formatText(users: ScoredUser[]): string {
  if (users.length === 0) {
    return 'No users found.';
  }

  const lines: string[] = [];
  lines.push(`Found ${users.length} user(s):\n`);

  for (const user of users) {
    lines.push(`─────────────────────────────────────────`);
    lines.push(`@${user.login}${user.name ? ` (${user.name})` : ''}`);
    lines.push(`  URL: ${user.url}`);
    if (user.location) {
      lines.push(`  Location: ${user.location}`);
    }
    if (user.bio) {
      lines.push(`  Bio: ${user.bio}`);
    }
    lines.push(`  Followers: ${user.followers} | Repos: ${user.repositories}`);
    lines.push(`  Relevance Score: ${user.score}`);

    if (user.matchingRepos && user.matchingRepos.length > 0) {
      lines.push(`  Matching Repositories (${user.matchingRepos.length}):`);
      for (const repo of user.matchingRepos.slice(0, 5)) {
        lines.push(`    - ${repo.name}: ${repo.url}`);
        if (repo.description) {
          lines.push(`      ${repo.description.slice(0, 80)}${repo.description.length > 80 ? '...' : ''}`);
        }
      }
      if (user.matchingRepos.length > 5) {
        lines.push(`    ... and ${user.matchingRepos.length - 5} more`);
      }
    }
  }

  return lines.join('\n');
}

export function formatJson(users: ScoredUser[]): string {
  return JSON.stringify(users, null, 2);
}

export function formatCsv(users: ScoredUser[]): string {
  const headers = ['login', 'name', 'bio', 'location', 'url', 'followers', 'repositories', 'matchingRepoCount', 'matchingRepos', 'score'];
  const lines: string[] = [headers.join(',')];

  for (const user of users) {
    const matchingRepoNames = user.matchingRepos?.map((r) => r.name).join('; ') || '';
    const row = [
      escapeCsvField(user.login),
      escapeCsvField(user.name ?? ''),
      escapeCsvField(user.bio ?? ''),
      escapeCsvField(user.location ?? ''),
      escapeCsvField(user.url),
      user.followers.toString(),
      user.repositories.toString(),
      (user.matchingRepos?.length || 0).toString(),
      escapeCsvField(matchingRepoNames),
      user.score.toString(),
    ];
    lines.push(row.join(','));
  }

  return lines.join('\n');
}

export function escapeCsvField(field: string): string {
  if (field.includes(',') || field.includes('"') || field.includes('\n')) {
    return `"${field.replace(/"/g, '""')}"`;
  }
  return field;
}

export function formatOutput(users: ScoredUser[], format: OutputFormat): string {
  switch (format) {
    case 'json':
      return formatJson(users);
    case 'csv':
      return formatCsv(users);
    case 'text':
    default:
      return formatText(users);
  }
}
