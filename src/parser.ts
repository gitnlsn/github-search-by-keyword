// Boolean expression parser for search keywords
// Supports: AND, OR, NOT operators, parentheses for grouping, quoted phrases

import type { BooleanExpressionNode, ParsedSearchExpression } from './types.js';

// Token types
type TokenType = 'KEYWORD' | 'AND' | 'OR' | 'NOT' | 'LPAREN' | 'RPAREN' | 'EOF';

interface Token {
  type: TokenType;
  value: string;
}

// Tokenizer
function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    // Skip whitespace
    if (/\s/.test(input[i])) {
      i++;
      continue;
    }

    // Parentheses
    if (input[i] === '(') {
      tokens.push({ type: 'LPAREN', value: '(' });
      i++;
      continue;
    }
    if (input[i] === ')') {
      tokens.push({ type: 'RPAREN', value: ')' });
      i++;
      continue;
    }

    // Quoted phrase
    if (input[i] === '"') {
      i++; // skip opening quote
      let phrase = '';
      while (i < input.length && input[i] !== '"') {
        phrase += input[i];
        i++;
      }
      i++; // skip closing quote
      if (phrase) {
        tokens.push({ type: 'KEYWORD', value: phrase });
      }
      continue;
    }

    // Word (keyword or operator)
    let word = '';
    while (i < input.length && /[^\s()]/.test(input[i]) && input[i] !== '"') {
      word += input[i];
      i++;
    }

    if (word) {
      const upperWord = word.toUpperCase();
      if (upperWord === 'AND') {
        tokens.push({ type: 'AND', value: 'AND' });
      } else if (upperWord === 'OR') {
        tokens.push({ type: 'OR', value: 'OR' });
      } else if (upperWord === 'NOT') {
        tokens.push({ type: 'NOT', value: 'NOT' });
      } else {
        tokens.push({ type: 'KEYWORD', value: word });
      }
    }
  }

  tokens.push({ type: 'EOF', value: '' });
  return tokens;
}

// Recursive descent parser
// Precedence (lowest to highest): OR < AND < NOT
class Parser {
  private tokens: Token[];
  private pos: number = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private current(): Token {
    return this.tokens[this.pos];
  }

  private consume(expected?: TokenType): Token {
    const token = this.current();
    if (expected && token.type !== expected) {
      throw new Error(`Expected ${expected} but got ${token.type}`);
    }
    this.pos++;
    return token;
  }

  private peek(): Token {
    return this.tokens[this.pos];
  }

  // Entry point
  parse(): BooleanExpressionNode {
    const result = this.parseOr();
    if (this.current().type !== 'EOF') {
      throw new Error(`Unexpected token: ${this.current().value}`);
    }
    return result;
  }

  // OR has lowest precedence
  private parseOr(): BooleanExpressionNode {
    let left = this.parseAnd();

    while (this.peek().type === 'OR') {
      this.consume('OR');
      const right = this.parseAnd();
      left = {
        type: 'binary',
        operator: 'OR',
        left,
        right,
      };
    }

    return left;
  }

  // AND has medium precedence (also handles implicit AND for space-separated keywords)
  private parseAnd(): BooleanExpressionNode {
    let left = this.parseNot();

    while (true) {
      const next = this.peek();

      if (next.type === 'AND') {
        this.consume('AND');
        const right = this.parseNot();
        left = {
          type: 'binary',
          operator: 'AND',
          left,
          right,
        };
      } else if (
        next.type === 'KEYWORD' ||
        next.type === 'NOT' ||
        next.type === 'LPAREN'
      ) {
        // Implicit AND: "python django" = "python AND django"
        const right = this.parseNot();
        left = {
          type: 'binary',
          operator: 'AND',
          left,
          right,
        };
      } else {
        break;
      }
    }

    return left;
  }

  // NOT has highest precedence (unary)
  private parseNot(): BooleanExpressionNode {
    if (this.peek().type === 'NOT') {
      this.consume('NOT');
      const operand = this.parseNot(); // Allow chained NOT
      return {
        type: 'unary',
        operator: 'NOT',
        operand,
      };
    }
    return this.parsePrimary();
  }

  // Primary: keyword or grouped expression
  private parsePrimary(): BooleanExpressionNode {
    const token = this.peek();

    if (token.type === 'LPAREN') {
      this.consume('LPAREN');
      const expr = this.parseOr();
      this.consume('RPAREN');
      return {
        type: 'group',
        expression: expr,
      };
    }

    if (token.type === 'KEYWORD') {
      this.consume('KEYWORD');
      return {
        type: 'keyword',
        value: token.value,
      };
    }

    throw new Error(`Unexpected token: ${token.type} (${token.value})`);
  }
}

// Extract keywords from AST
function extractKeywords(
  node: BooleanExpressionNode,
  negated: boolean = false
): { positive: string[]; negated: string[] } {
  const positive: string[] = [];
  const negatedKw: string[] = [];

  function traverse(n: BooleanExpressionNode, isNegated: boolean): void {
    switch (n.type) {
      case 'keyword':
        if (isNegated) {
          negatedKw.push(n.value);
        } else {
          positive.push(n.value);
        }
        break;
      case 'binary':
        traverse(n.left, isNegated);
        traverse(n.right, isNegated);
        break;
      case 'unary':
        if (n.operator === 'NOT') {
          traverse(n.operand, !isNegated);
        }
        break;
      case 'group':
        traverse(n.expression, isNegated);
        break;
    }
  }

  traverse(node, negated);
  return { positive, negated: negatedKw };
}

// Convert AST to GitHub search query syntax
export function toGitHubQuery(node: BooleanExpressionNode): string {
  switch (node.type) {
    case 'keyword':
      // Quote phrases with spaces
      if (node.value.includes(' ')) {
        return `"${node.value}"`;
      }
      return node.value;

    case 'binary':
      const left = toGitHubQuery(node.left);
      const right = toGitHubQuery(node.right);
      if (node.operator === 'AND') {
        // GitHub uses space for AND
        return `${left} ${right}`;
      } else {
        // OR is explicit
        return `${left} OR ${right}`;
      }

    case 'unary':
      // NOT is the only unary operator
      const operand = toGitHubQuery(node.operand);
      // GitHub uses - prefix for NOT
      return `-${operand}`;

    case 'group':
      // GitHub doesn't support parentheses in the same way
      // We flatten and let the query work as best it can
      return toGitHubQuery(node.expression);
  }
}

// Main parse function
export function parseSearchExpression(input: string): ParsedSearchExpression {
  const trimmed = input.trim();

  if (!trimmed) {
    throw new Error('Search expression cannot be empty');
  }

  const tokens = tokenize(trimmed);
  const parser = new Parser(tokens);
  const ast = parser.parse();
  const { positive, negated } = extractKeywords(ast);

  if (positive.length === 0 && negated.length > 0) {
    throw new Error('Search expression must contain at least one positive keyword (not just NOT terms)');
  }

  return {
    ast,
    keywords: positive,
    negatedKeywords: negated,
    originalInput: trimmed,
  };
}

// Validate expression syntax (returns error message or null if valid)
export function validateExpression(input: string): string | null {
  try {
    parseSearchExpression(input);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : 'Invalid expression';
  }
}
