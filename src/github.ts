import type {
  GitHubUser,
  ScoredUser,
  SearchOptions,
  GitHubGraphQLResponse,
  RepoSearchResponse,
  MatchingRepository,
  UserDetailsResponse,
  ParsedSearchExpression,
} from './types.js';
import { parseSearchExpression, toGitHubQuery } from './parser.js';

const GITHUB_GRAPHQL_API = 'https://api.github.com/graphql';

const SEARCH_USERS_QUERY = `
query SearchUsers($query: String!, $first: Int!) {
  search(query: $query, type: USER, first: $first) {
    userCount
    edges {
      node {
        ... on User {
          login
          name
          bio
          location
          url
          followers {
            totalCount
          }
          repositories {
            totalCount
          }
        }
      }
    }
  }
}
`;

const SEARCH_REPOS_QUERY = `
query SearchRepos($query: String!, $first: Int!) {
  search(query: $query, type: REPOSITORY, first: $first) {
    repositoryCount
    edges {
      node {
        ... on Repository {
          name
          description
          url
          owner {
            login
          }
        }
      }
    }
  }
}
`;

function buildFetchUsersQuery(logins: string[]): string {
  const userFragments = logins
    .map(
      (login, index) => `
    user${index}: user(login: "${login}") {
      login
      name
      bio
      location
      url
      followers {
        totalCount
      }
      repositories {
        totalCount
      }
    }`
    )
    .join('\n');

  return `query FetchUsers { ${userFragments} }`;
}

export function buildSearchQuery(options: SearchOptions, expression?: ParsedSearchExpression): string {
  const parts: string[] = [];

  // Convert expression to GitHub query syntax, or use keyword directly
  const searchTerm = expression ? toGitHubQuery(expression.ast) : options.keyword;

  // Add search qualifiers to find keyword in bio OR name OR readme (comma = OR in GitHub search)
  parts.push(`${searchTerm} in:bio,name,readme`);

  if (options.location) {
    parts.push(`location:"${options.location}"`);
  }

  return parts.join(' ');
}

export function buildRepoSearchQuery(keyword: string, userLogins: string[], expression?: ParsedSearchExpression): string {
  // Search repos with keyword in name, description, or readme owned by these users
  const userFilter = userLogins.map((login) => `user:${login}`).join(' ');
  const searchTerm = expression ? toGitHubQuery(expression.ast) : keyword;
  return `${searchTerm} in:name,description,readme ${userFilter}`;
}

async function graphqlRequest<T>(query: string, variables: Record<string, unknown>, token: string): Promise<T> {
  const response = await fetch(GITHUB_GRAPHQL_API, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'talent-discovery-cli',
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    throw new Error(`GitHub API error: ${response.status} ${response.statusText}`);
  }

  return response.json();
}

export async function searchGitHubUsers(
  options: SearchOptions,
  token: string,
  expression?: ParsedSearchExpression
): Promise<GitHubUser[]> {
  const query = buildSearchQuery(options, expression);

  const result = await graphqlRequest<GitHubGraphQLResponse>(
    SEARCH_USERS_QUERY,
    {
      query,
      first: Math.min(options.limit, 100), // GitHub API limits to 100
    },
    token
  );

  if (result.errors) {
    throw new Error(`GraphQL error: ${result.errors.map((e) => e.message).join(', ')}`);
  }

  if (!result.data) {
    throw new Error('No data returned from GitHub API');
  }

  return result.data.search.edges
    .filter((edge) => edge.node.login) // Filter out any empty nodes
    .map((edge) => ({
      login: edge.node.login,
      name: edge.node.name,
      bio: edge.node.bio,
      location: edge.node.location,
      url: edge.node.url,
      followers: edge.node.followers.totalCount,
      repositories: edge.node.repositories.totalCount,
    }));
}

export async function searchUserRepositories(
  keyword: string,
  userLogins: string[],
  token: string,
  expression?: ParsedSearchExpression
): Promise<Map<string, MatchingRepository[]>> {
  const reposByUser = new Map<string, MatchingRepository[]>();

  if (userLogins.length === 0) {
    return reposByUser;
  }

  // Initialize map for all users
  for (const login of userLogins) {
    reposByUser.set(login, []);
  }

  // Search for repos matching keyword owned by these users
  // GitHub search has a limit on query length, so batch if needed
  const batchSize = 10;
  for (let i = 0; i < userLogins.length; i += batchSize) {
    const batch = userLogins.slice(i, i + batchSize);
    const query = buildRepoSearchQuery(keyword, batch, expression);

    try {
      const result = await graphqlRequest<RepoSearchResponse>(
        SEARCH_REPOS_QUERY,
        { query, first: 100 },
        token
      );

      if (result.data?.search.edges) {
        for (const edge of result.data.search.edges) {
          if (edge.node.owner) {
            const ownerLogin = edge.node.owner.login;
            const repos = reposByUser.get(ownerLogin) || [];
            repos.push({
              name: edge.node.name,
              description: edge.node.description,
              url: edge.node.url,
            });
            reposByUser.set(ownerLogin, repos);
          }
        }
      }
    } catch (error) {
      // Continue with other batches if one fails
      console.error(`Warning: Failed to search repos for batch: ${error}`);
    }
  }

  return reposByUser;
}

export function buildGlobalRepoSearchQuery(keyword: string, expression?: ParsedSearchExpression): string {
  const searchTerm = expression ? toGitHubQuery(expression.ast) : keyword;
  return `${searchTerm} in:name,description,readme`;
}

export async function searchRepositoriesByKeyword(
  keyword: string,
  limit: number,
  token: string,
  expression?: ParsedSearchExpression
): Promise<{ repos: MatchingRepository[]; ownerLogins: string[] }> {
  const query = buildGlobalRepoSearchQuery(keyword, expression);

  const result = await graphqlRequest<RepoSearchResponse>(
    SEARCH_REPOS_QUERY,
    { query, first: Math.min(limit, 100) },
    token
  );

  if (result.errors) {
    throw new Error(`GraphQL error: ${result.errors.map((e) => e.message).join(', ')}`);
  }

  const repos: MatchingRepository[] = [];
  const ownerLoginsSet = new Set<string>();

  if (result.data?.search.edges) {
    for (const edge of result.data.search.edges) {
      if (edge.node.owner) {
        repos.push({
          name: edge.node.name,
          description: edge.node.description,
          url: edge.node.url,
        });
        ownerLoginsSet.add(edge.node.owner.login);
      }
    }
  }

  return { repos, ownerLogins: Array.from(ownerLoginsSet) };
}

export async function fetchUsersByLogins(
  logins: string[],
  token: string
): Promise<GitHubUser[]> {
  if (logins.length === 0) {
    return [];
  }

  const users: GitHubUser[] = [];

  // GitHub GraphQL has limits, batch requests
  const batchSize = 20;
  for (let i = 0; i < logins.length; i += batchSize) {
    const batch = logins.slice(i, i + batchSize);
    const query = buildFetchUsersQuery(batch);

    try {
      const result = await graphqlRequest<UserDetailsResponse>(query, {}, token);

      if (result.data) {
        for (let j = 0; j < batch.length; j++) {
          const userData = result.data[`user${j}`];
          if (userData) {
            users.push({
              login: userData.login,
              name: userData.name,
              bio: userData.bio,
              location: userData.location,
              url: userData.url,
              followers: userData.followers.totalCount,
              repositories: userData.repositories.totalCount,
            });
          }
        }
      }
    } catch (error) {
      console.error(`Warning: Failed to fetch user details for batch: ${error}`);
    }
  }

  return users;
}

export function calculateRelevanceScore(
  user: GitHubUser,
  keyword: string,
  expression?: ParsedSearchExpression
): number {
  let score = 0;

  // Get keywords to score - either from expression or single keyword
  const positiveKeywords = expression?.keywords || [keyword];
  const negatedKeywords = expression?.negatedKeywords || [];

  // Score positive keywords
  for (const kw of positiveKeywords) {
    const keywordLower = kw.toLowerCase();

    // Bio has high weight (3 points per occurrence)
    if (user.bio) {
      const bioLower = user.bio.toLowerCase();
      const bioMatches = countOccurrences(bioLower, keywordLower);
      score += bioMatches * 3;
    }

    // Name has medium weight (2 points per occurrence)
    if (user.name) {
      const nameLower = user.name.toLowerCase();
      const nameMatches = countOccurrences(nameLower, keywordLower);
      score += nameMatches * 2;
    }

    // Login/username has low weight (1 point per occurrence)
    const loginLower = user.login.toLowerCase();
    const loginMatches = countOccurrences(loginLower, keywordLower);
    score += loginMatches;

    // Matching repositories (2 points per repo, plus extra for keyword matches)
    if (user.matchingRepos && user.matchingRepos.length > 0) {
      for (const repo of user.matchingRepos) {
        score += 2; // Base score for having a matching repo

        // Extra points for keyword in repo name
        const repoNameMatches = countOccurrences(repo.name.toLowerCase(), keywordLower);
        score += repoNameMatches * 2;

        // Extra points for keyword in repo description
        if (repo.description) {
          const descMatches = countOccurrences(repo.description.toLowerCase(), keywordLower);
          score += descMatches;
        }
      }
    }
  }

  // Penalize negated keyword matches (reduce score for NOT terms found)
  for (const kw of negatedKeywords) {
    const keywordLower = kw.toLowerCase();

    if (user.bio) {
      const bioMatches = countOccurrences(user.bio.toLowerCase(), keywordLower);
      score -= bioMatches * 5; // Heavy penalty for negated terms in bio
    }

    if (user.name) {
      const nameMatches = countOccurrences(user.name.toLowerCase(), keywordLower);
      score -= nameMatches * 3;
    }

    const loginMatches = countOccurrences(user.login.toLowerCase(), keywordLower);
    score -= loginMatches * 2;

    if (user.matchingRepos) {
      for (const repo of user.matchingRepos) {
        const repoNameMatches = countOccurrences(repo.name.toLowerCase(), keywordLower);
        score -= repoNameMatches * 3;

        if (repo.description) {
          const descMatches = countOccurrences(repo.description.toLowerCase(), keywordLower);
          score -= descMatches * 2;
        }
      }
    }
  }

  return Math.max(0, score); // Don't go below 0
}

export function countOccurrences(text: string, keyword: string): number {
  if (!text || !keyword) return 0;

  let count = 0;
  let position = 0;

  while ((position = text.indexOf(keyword, position)) !== -1) {
    count++;
    position += keyword.length;
  }

  return count;
}

export function rankUsers(
  users: GitHubUser[],
  keyword: string,
  expression?: ParsedSearchExpression
): ScoredUser[] {
  return users
    .map((user) => ({
      ...user,
      score: calculateRelevanceScore(user, keyword, expression),
    }))
    .sort((a, b) => b.score - a.score);
}

export async function searchAndRankUsers(
  options: SearchOptions,
  token: string,
  expression?: ParsedSearchExpression
): Promise<ScoredUser[]> {
  // Parse expression if not provided
  const parsedExpression = expression || parseSearchExpression(options.keyword);

  // 1. Search users by keyword (existing)
  const usersFromUserSearch = await searchGitHubUsers(options, token, parsedExpression);

  // 2. Search repos by keyword globally (NEW)
  const { ownerLogins } = await searchRepositoriesByKeyword(
    options.keyword,
    options.limit * 2,
    token,
    parsedExpression
  );

  // 3. Find owners not already in user list
  const existingLogins = new Set(usersFromUserSearch.map((u) => u.login));
  const newOwnerLogins = ownerLogins.filter((l) => !existingLogins.has(l));

  // 4. Fetch details for new owners
  const usersFromRepos = await fetchUsersByLogins(newOwnerLogins, token);

  // 5. Merge all users
  let allUsers = [...usersFromUserSearch, ...usersFromRepos];

  // 5.5 Filter by location if specified
  if (options.location) {
    const locationLower = options.location.toLowerCase();
    allUsers = allUsers.filter(
      (user) => user.location?.toLowerCase().includes(locationLower)
    );
  }

  // 6. Get matching repos for all users
  const allLogins = allUsers.map((u) => u.login);
  const reposByUser = await searchUserRepositories(options.keyword, allLogins, token, parsedExpression);

  // 7. Attach repos and rank
  const usersWithRepos = allUsers.map((user) => ({
    ...user,
    matchingRepos: reposByUser.get(user.login) || [],
  }));

  const rankedUsers = rankUsers(usersWithRepos, options.keyword, parsedExpression);

  // 8. Apply limit to final results
  return rankedUsers.slice(0, options.limit);
}
