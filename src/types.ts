export interface MatchingRepository {
  name: string;
  description: string | null;
  url: string;
}

export interface GitHubUser {
  login: string;
  name: string | null;
  bio: string | null;
  location: string | null;
  url: string;
  followers: number;
  repositories: number;
  matchingRepos?: MatchingRepository[];
}

export interface ScoredUser extends GitHubUser {
  score: number;
}

export interface SearchOptions {
  keyword: string;
  location?: string;
  limit: number;
}

export type OutputFormat = 'text' | 'json' | 'csv';

export interface GitHubGraphQLResponse {
  data?: {
    search: {
      userCount: number;
      edges: Array<{
        node: {
          login: string;
          name: string | null;
          bio: string | null;
          location: string | null;
          url: string;
          followers: {
            totalCount: number;
          };
          repositories: {
            totalCount: number;
          };
        };
      }>;
    };
  };
  errors?: Array<{ message: string }>;
}

export interface RepoSearchResponse {
  data?: {
    search: {
      repositoryCount: number;
      edges: Array<{
        node: {
          name: string;
          description: string | null;
          url: string;
          owner: {
            login: string;
          };
        };
      }>;
    };
  };
  errors?: Array<{ message: string }>;
}

export interface UserDetailsResponse {
  data?: {
    [key: string]: {
      login: string;
      name: string | null;
      bio: string | null;
      location: string | null;
      url: string;
      followers: {
        totalCount: number;
      };
      repositories: {
        totalCount: number;
      };
    } | null;
  };
  errors?: Array<{ message: string }>;
}
