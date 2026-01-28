import { describe, it, expect } from 'vitest';
import {
  buildSearchQuery,
  buildRepoSearchQuery,
  buildGlobalRepoSearchQuery,
  calculateRelevanceScore,
  countOccurrences,
  rankUsers,
} from '../src/github.js';
import type { GitHubUser } from '../src/types.js';

describe('buildSearchQuery', () => {
  it('builds basic query with keyword', () => {
    const query = buildSearchQuery({ keyword: 'elasticsearch', limit: 20 });
    expect(query).toContain('elasticsearch');
    expect(query).toContain('in:bio');
    expect(query).toContain('in:name');
    expect(query).toContain('in:readme');
  });

  it('includes location filter when provided', () => {
    const query = buildSearchQuery({
      keyword: 'react',
      location: 'San Francisco',
      limit: 20,
    });
    expect(query).toContain('location:"San Francisco"');
  });

  it('handles keyword without location', () => {
    const query = buildSearchQuery({ keyword: 'python', limit: 10 });
    expect(query).not.toContain('location:');
  });
});

describe('buildRepoSearchQuery', () => {
  it('builds query with keyword and user filters', () => {
    const query = buildRepoSearchQuery('elasticsearch', ['user1', 'user2']);
    expect(query).toContain('elasticsearch');
    expect(query).toContain('user:user1');
    expect(query).toContain('user:user2');
    expect(query).toContain('in:name,description,readme');
  });

  it('handles single user', () => {
    const query = buildRepoSearchQuery('react', ['singleuser']);
    expect(query).toContain('user:singleuser');
  });
});

describe('buildGlobalRepoSearchQuery', () => {
  it('builds query with keyword for global repo search', () => {
    const query = buildGlobalRepoSearchQuery('elasticsearch');
    expect(query).toContain('elasticsearch');
    expect(query).toContain('in:name,description,readme');
  });

  it('does not include user filter', () => {
    const query = buildGlobalRepoSearchQuery('react');
    expect(query).not.toContain('user:');
  });
});

describe('countOccurrences', () => {
  it('counts single occurrence', () => {
    expect(countOccurrences('hello world', 'world')).toBe(1);
  });

  it('counts multiple occurrences', () => {
    expect(countOccurrences('elastic elasticsearch elasticity', 'elastic')).toBe(3);
  });

  it('returns 0 for no matches', () => {
    expect(countOccurrences('hello world', 'foo')).toBe(0);
  });

  it('handles empty strings', () => {
    expect(countOccurrences('', 'test')).toBe(0);
    expect(countOccurrences('test', '')).toBe(0);
  });

  it('is case-sensitive', () => {
    expect(countOccurrences('Hello HELLO hello', 'hello')).toBe(1);
  });
});

describe('calculateRelevanceScore', () => {
  const baseUser: GitHubUser = {
    login: 'testuser',
    name: null,
    bio: null,
    location: null,
    url: 'https://github.com/testuser',
    followers: 100,
    repositories: 50,
  };

  it('scores bio matches with high weight (3 points)', () => {
    const user: GitHubUser = {
      ...baseUser,
      bio: 'I love elasticsearch and work with elasticsearch daily',
    };
    const score = calculateRelevanceScore(user, 'elasticsearch');
    expect(score).toBe(6); // 2 occurrences * 3 weight
  });

  it('scores name matches with medium weight (2 points)', () => {
    const user: GitHubUser = {
      ...baseUser,
      name: 'Elastic Developer',
    };
    const score = calculateRelevanceScore(user, 'elastic');
    expect(score).toBe(2); // 1 occurrence * 2 weight
  });

  it('scores login matches with low weight (1 point)', () => {
    const user: GitHubUser = {
      ...baseUser,
      login: 'elasticfan',
    };
    const score = calculateRelevanceScore(user, 'elastic');
    expect(score).toBe(1); // 1 occurrence * 1 weight
  });

  it('combines scores from multiple fields', () => {
    const user: GitHubUser = {
      ...baseUser,
      login: 'elasticuser',
      name: 'Elastic Expert',
      bio: 'Elasticsearch specialist',
    };
    const score = calculateRelevanceScore(user, 'elastic');
    // bio: 1 * 3 = 3, name: 1 * 2 = 2, login: 1 * 1 = 1
    expect(score).toBe(6);
  });

  it('returns 0 for no matches', () => {
    const score = calculateRelevanceScore(baseUser, 'nonexistent');
    expect(score).toBe(0);
  });

  it('is case-insensitive', () => {
    const user: GitHubUser = {
      ...baseUser,
      bio: 'ELASTICSEARCH expert',
    };
    const score = calculateRelevanceScore(user, 'elasticsearch');
    expect(score).toBe(3);
  });

  it('scores matching repositories', () => {
    const user: GitHubUser = {
      ...baseUser,
      matchingRepos: [
        { name: 'elasticsearch-client', description: 'An elasticsearch wrapper', url: 'https://github.com/test/elasticsearch-client' },
        { name: 'other-repo', description: 'Uses elasticsearch', url: 'https://github.com/test/other-repo' },
      ],
    };
    const score = calculateRelevanceScore(user, 'elasticsearch');
    // Repo 1: base 2 + name match 2 + desc match 1 = 5
    // Repo 2: base 2 + desc match 1 = 3
    // Total: 8
    expect(score).toBe(8);
  });

  it('handles repos with null description', () => {
    const user: GitHubUser = {
      ...baseUser,
      matchingRepos: [
        { name: 'elasticsearch-tools', description: null, url: 'https://github.com/test/elasticsearch-tools' },
      ],
    };
    const score = calculateRelevanceScore(user, 'elasticsearch');
    // base 2 + name match 2 = 4
    expect(score).toBe(4);
  });
});

describe('rankUsers', () => {
  const users: GitHubUser[] = [
    {
      login: 'user1',
      name: 'Regular User',
      bio: 'I code stuff',
      location: 'NYC',
      url: 'https://github.com/user1',
      followers: 10,
      repositories: 5,
    },
    {
      login: 'elasticfan',
      name: 'Elastic Expert',
      bio: 'Elasticsearch elasticsearch elasticsearch specialist',
      location: 'SF',
      url: 'https://github.com/elasticfan',
      followers: 1000,
      repositories: 50,
    },
    {
      login: 'user3',
      name: 'Another Dev',
      bio: 'I use elasticsearch sometimes',
      location: 'LA',
      url: 'https://github.com/user3',
      followers: 100,
      repositories: 20,
    },
  ];

  it('ranks users by score descending', () => {
    const ranked = rankUsers(users, 'elasticsearch');
    expect(ranked[0].login).toBe('elasticfan');
    expect(ranked[1].login).toBe('user3');
    expect(ranked[2].login).toBe('user1');
  });

  it('adds score property to each user', () => {
    const ranked = rankUsers(users, 'elasticsearch');
    ranked.forEach((user) => {
      expect(user).toHaveProperty('score');
      expect(typeof user.score).toBe('number');
    });
  });

  it('handles empty user list', () => {
    const ranked = rankUsers([], 'test');
    expect(ranked).toEqual([]);
  });

  it('assigns correct scores', () => {
    const ranked = rankUsers(users, 'elasticsearch');
    expect(ranked[0].score).toBeGreaterThan(ranked[1].score);
    expect(ranked[1].score).toBeGreaterThan(ranked[2].score);
  });

  it('includes matching repos in ranking', () => {
    const usersWithRepos: GitHubUser[] = [
      {
        ...users[0],
        matchingRepos: [
          { name: 'elasticsearch-plugin', description: 'A plugin', url: 'https://github.com/user1/elasticsearch-plugin' },
        ],
      },
      users[1],
    ];
    const ranked = rankUsers(usersWithRepos, 'elasticsearch');
    // user1 now has repo score, should affect ranking
    expect(ranked[0].login).toBe('elasticfan'); // Still first due to bio matches
    expect(ranked[1].score).toBeGreaterThan(0); // user1 now has a score
  });
});
