import { describe, it, expect, beforeAll } from 'vitest';
import { searchAndRankUsers, searchGitHubUsers, searchUserRepositories } from '../src/github.js';
import { formatOutput } from '../src/formatter.js';

// Integration tests require GITHUB_TOKEN environment variable
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;

// Skip all tests if no token is available
const describeIf = GITHUB_TOKEN ? describe : describe.skip;

describeIf('Integration: GitHub API', () => {
  it('searches for users with a keyword', async () => {
    const users = await searchGitHubUsers(
      { keyword: 'elasticsearch', limit: 5 },
      GITHUB_TOKEN!
    );

    expect(Array.isArray(users)).toBe(true);
    // Should return some results (may be 0 if no matches)
    expect(users.length).toBeGreaterThanOrEqual(0);

    if (users.length > 0) {
      const user = users[0];
      expect(user).toHaveProperty('login');
      expect(user).toHaveProperty('url');
      expect(user).toHaveProperty('followers');
      expect(user).toHaveProperty('repositories');
    }
  });

  it('searches for user repositories', async () => {
    // First get some users
    const users = await searchGitHubUsers(
      { keyword: 'golang', limit: 3 },
      GITHUB_TOKEN!
    );

    if (users.length > 0) {
      const userLogins = users.map((u) => u.login);
      const reposByUser = await searchUserRepositories('golang', userLogins, GITHUB_TOKEN!);

      expect(reposByUser instanceof Map).toBe(true);

      // Each user should have an entry in the map
      for (const login of userLogins) {
        expect(reposByUser.has(login)).toBe(true);
        const repos = reposByUser.get(login)!;
        expect(Array.isArray(repos)).toBe(true);

        if (repos.length > 0) {
          expect(repos[0]).toHaveProperty('name');
          expect(repos[0]).toHaveProperty('url');
        }
      }
    }
  });

  it('performs full search and rank flow', async () => {
    const results = await searchAndRankUsers(
      { keyword: 'elasticsearch', limit: 5, location: "Brazil" },
      GITHUB_TOKEN!
    );

    expect(Array.isArray(results)).toBe(true);

    if (results.length > 0) {
      // Results should have scores
      expect(results[0]).toHaveProperty('score');
      expect(typeof results[0].score).toBe('number');

      // Results should be sorted by score descending
      for (let i = 1; i < results.length; i++) {
        expect(results[i - 1].score).toBeGreaterThanOrEqual(results[i].score);
      }

      // Results should have matchingRepos
      expect(results[0]).toHaveProperty('matchingRepos');
      expect(Array.isArray(results[0].matchingRepos)).toBe(true);
    }
  });

  it('respects the limit parameter', async () => {
    const limit = 3;
    const results = await searchAndRankUsers(
      { keyword: 'python', limit },
      GITHUB_TOKEN!
    );

    expect(results.length).toBeLessThanOrEqual(limit);
  });

  it('handles location filter', async () => {
    const results = await searchAndRankUsers(
      { keyword: 'javascript', location: 'San Francisco', limit: 5 },
      GITHUB_TOKEN!
    );

    expect(Array.isArray(results)).toBe(true);
    // Location filter may result in fewer or no results
  });
});

describeIf('Integration: Output Formatting', () => {
  it('formats real API results as text', async () => {
    const results = await searchAndRankUsers(
      { keyword: 'golang', limit: 3 },
      GITHUB_TOKEN!
    );

    const output = formatOutput(results, 'text');

    expect(typeof output).toBe('string');
    if (results.length > 0) {
      expect(output).toContain('@');
      expect(output).toContain('Relevance Score');
    }
  });

  it('formats real API results as JSON', async () => {
    const results = await searchAndRankUsers(
      { keyword: 'golang', limit: 3 },
      GITHUB_TOKEN!
    );

    const output = formatOutput(results, 'json');

    // Should be valid JSON
    const parsed = JSON.parse(output);
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.length).toBe(results.length);
  });

  it('formats real API results as CSV', async () => {
    const results = await searchAndRankUsers(
      { keyword: 'golang', limit: 3 },
      GITHUB_TOKEN!
    );

    const output = formatOutput(results, 'csv');
    const lines = output.split('\n');

    // Should have header
    expect(lines[0]).toContain('login');
    expect(lines[0]).toContain('score');

    // Should have data rows matching results
    expect(lines.length).toBe(results.length + 1);
  });
});

describeIf('Integration: Error Handling', () => {
  it('throws error with invalid token', async () => {
    await expect(
      searchGitHubUsers({ keyword: 'test', limit: 5 }, 'invalid-token')
    ).rejects.toThrow();
  });

  it('handles empty search results gracefully', async () => {
    // Use a very specific/unlikely search term
    const results = await searchAndRankUsers(
      { keyword: 'xyzzy123notarealterm456', limit: 5 },
      GITHUB_TOKEN!
    );

    expect(Array.isArray(results)).toBe(true);
    expect(results.length).toBe(0);

    // Should format empty results properly
    const output = formatOutput(results, 'text');
    expect(output).toBe('No users found.');
  });
});

describeIf('Integration: searchGitHubUsers with well-known users', () => {
  it('finds torvalds when searching by username', async () => {
    const users = await searchGitHubUsers(
      { keyword: 'torvalds', limit: 10 },
      GITHUB_TOKEN!
    );

    expect(users.length).toBeGreaterThan(0);

    const torvalds = users.find(u => u.login === 'torvalds');
    expect(torvalds).toBeDefined();
    expect(torvalds!.url).toBe('https://github.com/torvalds');
  });

  it('returns correct user data structure for well-known user', async () => {
    const users = await searchGitHubUsers(
      { keyword: 'torvalds', limit: 10 },
      GITHUB_TOKEN!
    );

    const torvalds = users.find(u => u.login === 'torvalds');
    expect(torvalds).toBeDefined();
    expect(torvalds!.login).toBe('torvalds');
    expect(torvalds!.url).toBe('https://github.com/torvalds');
    expect(typeof torvalds!.followers).toBe('number');
    expect(typeof torvalds!.repositories).toBe('number');
    expect(torvalds!.followers).toBeGreaterThan(100000); // torvalds has 200k+ followers
  });
});

describeIf('Integration: searchAndRankUsers with well-known users', () => {
  it('finds torvalds when searching by username', async () => {
    const results = await searchAndRankUsers(
      { keyword: 'torvalds', limit: 10 },
      GITHUB_TOKEN!
    );

    expect(results.length).toBeGreaterThan(0);

    const torvalds = results.find(u => u.login === 'torvalds');
    expect(torvalds).toBeDefined();
    expect(torvalds!.url).toBe('https://github.com/torvalds');
  });

  it('returns correct ranked user data structure for well-known user', async () => {
    const results = await searchAndRankUsers(
      { keyword: 'torvalds', limit: 10 },
      GITHUB_TOKEN!
    );

    const torvalds = results.find(u => u.login === 'torvalds');
    expect(torvalds).toBeDefined();
    expect(torvalds!.login).toBe('torvalds');
    expect(torvalds!.url).toBe('https://github.com/torvalds');
    expect(typeof torvalds!.followers).toBe('number');
    expect(typeof torvalds!.repositories).toBe('number');
    expect(torvalds!.followers).toBeGreaterThan(100000); // torvalds has 200k+ followers

    // Verify ranking-specific properties
    expect(typeof torvalds!.score).toBe('number');
    expect(torvalds!.score).toBeGreaterThan(0);
    expect(Array.isArray(torvalds!.matchingRepos)).toBe(true);
  });

  it('ranks torvalds with a positive score', async () => {
    const results = await searchAndRankUsers(
      { keyword: 'torvalds', limit: 10 },
      GITHUB_TOKEN!
    );

    const torvalds = results.find(u => u.login === 'torvalds');
    expect(torvalds).toBeDefined();

    // torvalds should have a positive score
    expect(torvalds!.score).toBeGreaterThan(0);
  });
});
