#!/usr/bin/env node

import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { searchAndRankUsers } from './github.js';
import { formatOutput } from './formatter.js';
import type { OutputFormat } from './types.js';

const argv = yargs(hideBin(process.argv))
  .command(
    'search <keyword>',
    'Search GitHub users by keyword',
    (yargs) => {
      return yargs
        .positional('keyword', {
          describe: 'Keyword to search for (e.g., elasticsearch)',
          type: 'string',
          demandOption: true,
        })
        .option('location', {
          alias: 'l',
          describe: 'Filter by location',
          type: 'string',
        })
        .option('limit', {
          alias: 'n',
          describe: 'Number of results to return',
          type: 'number',
          default: 20,
        })
        .option('format', {
          alias: 'f',
          describe: 'Output format',
          choices: ['text', 'json', 'csv'] as const,
          default: 'text' as OutputFormat,
        });
    },
    async (args) => {
      const token = process.env.GITHUB_TOKEN;

      console.log('\n🔍 Search Parameters:');
      console.log(`   Keyword:  ${args.keyword}`);
      console.log(`   Location: ${args.location ?? 'Any'}`);
      console.log(`   Limit:    ${args.limit}`);
      console.log(`   Format:   ${args.format}\n`);

      if (!token) {
        console.error('Error: GITHUB_TOKEN environment variable is required.');
        console.error('Create a token at https://github.com/settings/tokens');
        console.error('Required scope: read:user');
        process.exit(1);
      }

      try {
        const users = await searchAndRankUsers(
          {
            keyword: args.keyword,
            location: args.location,
            limit: args.limit,
          },
          token
        );

        const output = formatOutput(users, args.format);
        console.log(output);
      } catch (error) {
        console.error('Error:', error instanceof Error ? error.message : error);
        process.exit(1);
      }
    }
  )
  .demandCommand(1, 'You must provide a command')
  .help()
  .alias('help', 'h')
  .version()
  .alias('version', 'v')
  .strict()
  .parse();
