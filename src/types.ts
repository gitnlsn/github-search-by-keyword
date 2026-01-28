// Boolean expression AST node types
export interface KeywordNode {
  type: 'keyword';
  value: string;
}

export interface BinaryOpNode {
  type: 'binary';
  operator: 'AND' | 'OR';
  left: BooleanExpressionNode;
  right: BooleanExpressionNode;
}

export interface UnaryOpNode {
  type: 'unary';
  operator: 'NOT';
  operand: BooleanExpressionNode;
}

export interface GroupNode {
  type: 'group';
  expression: BooleanExpressionNode;
}

export type BooleanExpressionNode = KeywordNode | BinaryOpNode | UnaryOpNode | GroupNode;

export interface ParsedSearchExpression {
  ast: BooleanExpressionNode;
  keywords: string[];        // Positive keywords for scoring
  negatedKeywords: string[]; // NOT keywords for filtering/penalty
  originalInput: string;     // Original input string
}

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
