import { describe, it, expect } from 'vitest';
import {
  formatText,
  formatJson,
  formatCsv,
  escapeCsvField,
  formatOutput,
} from '../src/formatter.js';
import type { ScoredUser } from '../src/types.js';

const sampleUsers: ScoredUser[] = [
  {
    login: 'elasticfan',
    name: 'Elastic Expert',
    bio: 'Elasticsearch specialist',
    location: 'San Francisco',
    url: 'https://github.com/elasticfan',
    followers: 1000,
    repositories: 50,
    matchingRepos: [
      { name: 'elasticsearch-client', description: 'ES client library', url: 'https://github.com/elasticfan/elasticsearch-client' },
      { name: 'search-tools', description: 'Search utilities', url: 'https://github.com/elasticfan/search-tools' },
    ],
    score: 15,
  },
  {
    login: 'user2',
    name: null,
    bio: null,
    location: null,
    url: 'https://github.com/user2',
    followers: 10,
    repositories: 5,
    score: 1,
  },
];

describe('formatText', () => {
  it('formats users as readable text', () => {
    const output = formatText(sampleUsers);
    expect(output).toContain('@elasticfan');
    expect(output).toContain('Elastic Expert');
    expect(output).toContain('San Francisco');
    expect(output).toContain('Elasticsearch specialist');
    expect(output).toContain('Relevance Score: 15');
  });

  it('handles empty user list', () => {
    const output = formatText([]);
    expect(output).toBe('No users found.');
  });

  it('handles users with null fields', () => {
    const output = formatText([sampleUsers[1]]);
    expect(output).toContain('@user2');
    expect(output).not.toContain('Location:');
    expect(output).not.toContain('Bio:');
  });

  it('shows user count', () => {
    const output = formatText(sampleUsers);
    expect(output).toContain('Found 2 user(s)');
  });

  it('displays matching repositories', () => {
    const output = formatText(sampleUsers);
    expect(output).toContain('Matching Repositories (2)');
    expect(output).toContain('elasticsearch-client');
    expect(output).toContain('search-tools');
  });

  it('limits displayed repos to 5', () => {
    const userWithManyRepos: ScoredUser = {
      ...sampleUsers[0],
      matchingRepos: Array(8).fill(null).map((_, i) => ({
        name: `repo-${i}`,
        description: `Description ${i}`,
        url: `https://github.com/test/repo-${i}`,
      })),
    };
    const output = formatText([userWithManyRepos]);
    expect(output).toContain('... and 3 more');
  });
});

describe('formatJson', () => {
  it('formats users as valid JSON', () => {
    const output = formatJson(sampleUsers);
    const parsed = JSON.parse(output);
    expect(parsed).toEqual(sampleUsers);
  });

  it('handles empty array', () => {
    const output = formatJson([]);
    expect(JSON.parse(output)).toEqual([]);
  });

  it('is properly indented', () => {
    const output = formatJson(sampleUsers);
    expect(output).toContain('\n');
    expect(output).toContain('  ');
  });

  it('includes matchingRepos in JSON output', () => {
    const output = formatJson(sampleUsers);
    const parsed = JSON.parse(output);
    expect(parsed[0].matchingRepos).toHaveLength(2);
    expect(parsed[0].matchingRepos[0].name).toBe('elasticsearch-client');
  });
});

describe('escapeCsvField', () => {
  it('returns plain field unchanged', () => {
    expect(escapeCsvField('simple')).toBe('simple');
  });

  it('wraps field with comma in quotes', () => {
    expect(escapeCsvField('hello, world')).toBe('"hello, world"');
  });

  it('wraps field with quotes and escapes inner quotes', () => {
    expect(escapeCsvField('say "hello"')).toBe('"say ""hello"""');
  });

  it('wraps field with newline in quotes', () => {
    expect(escapeCsvField('line1\nline2')).toBe('"line1\nline2"');
  });

  it('handles empty string', () => {
    expect(escapeCsvField('')).toBe('');
  });
});

describe('formatCsv', () => {
  it('includes header row with repo columns', () => {
    const output = formatCsv(sampleUsers);
    const lines = output.split('\n');
    expect(lines[0]).toBe('login,name,bio,location,url,followers,repositories,matchingRepoCount,matchingRepos,score');
  });

  it('formats data rows correctly', () => {
    const output = formatCsv(sampleUsers);
    const lines = output.split('\n');
    expect(lines[1]).toContain('elasticfan');
    expect(lines[1]).toContain('Elastic Expert');
    expect(lines[1]).toContain('1000');
    expect(lines[1]).toContain('15');
  });

  it('includes matching repo count and names', () => {
    const output = formatCsv(sampleUsers);
    const lines = output.split('\n');
    expect(lines[1]).toContain('2'); // matchingRepoCount
    expect(lines[1]).toContain('elasticsearch-client; search-tools');
  });

  it('handles null values as empty strings', () => {
    const output = formatCsv([sampleUsers[1]]);
    const lines = output.split('\n');
    expect(lines[1]).toContain('user2,,');
  });

  it('handles empty user list', () => {
    const output = formatCsv([]);
    const lines = output.split('\n');
    expect(lines.length).toBe(1); // Only header
  });
});

describe('formatOutput', () => {
  it('uses text formatter by default', () => {
    const output = formatOutput(sampleUsers, 'text');
    expect(output).toContain('@elasticfan');
    expect(output).toContain('Relevance Score');
  });

  it('uses json formatter', () => {
    const output = formatOutput(sampleUsers, 'json');
    expect(() => JSON.parse(output)).not.toThrow();
  });

  it('uses csv formatter', () => {
    const output = formatOutput(sampleUsers, 'csv');
    expect(output.split('\n')[0]).toContain('login,name');
  });
});
