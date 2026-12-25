// Reads public GitHub data for config.username and writes profile/data/github.json.
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('.', import.meta.url);
const { username } = JSON.parse(await readFile(new URL('config.json', root)));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('No GITHUB_TOKEN set, skipping fetch. Cards will use sample data.');
  process.exit(0);
}

async function gql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${token}`, 'user-agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) {
    throw new Error(`GitHub API ${res.status}: ${JSON.stringify(body.errors ?? body.message)}`);
  }
  return body.data;
}

const { user } = await gql(
  `query($login: String!) {
    user(login: $login) {
      followers { totalCount }
      pullRequests { totalCount }
      issues { totalCount }
      contributionsCollection {
        totalCommitContributions
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount contributionLevel weekday } }
        }
      }
    }
  }`,
  { login: username },
);

const repos = [];
let after = null;
do {
  const { user: page } = await gql(
    `query($login: String!, $after: String) {
      user(login: $login) {
        repositories(first: 100, after: $after, ownerAffiliations: OWNER, privacy: PUBLIC) {
          totalCount
          pageInfo { hasNextPage endCursor }
          nodes {
            isFork
            stargazerCount
            languages(first: 20) { edges { size node { name } } }
          }
        }
      }
    }`,
    { login: username, after },
  );
  repos.push(...page.repositories.nodes);
  after = page.repositories.pageInfo.hasNextPage ? page.repositories.pageInfo.endCursor : null;
} while (after);

const own = repos.filter((r) => !r.isFork);
const languages = {};
for (const repo of own) {
  for (const { size, node } of repo.languages.edges) {
    languages[node.name] = (languages[node.name] ?? 0) + size;
  }
}

const levels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
const calendar = user.contributionsCollection.contributionCalendar;
const data = {
  commits: user.contributionsCollection.totalCommitContributions,
  pullRequests: user.pullRequests.totalCount,
  issues: user.issues.totalCount,
  stars: own.reduce((sum, r) => sum + r.stargazerCount, 0),
  repos: repos.length,
  followers: user.followers.totalCount,
  total: calendar.totalContributions,
  weeks: calendar.weeks.map((w) =>
    w.contributionDays.map((d) => ({
      date: d.date,
      count: d.contributionCount,
      level: levels.indexOf(d.contributionLevel),
      weekday: d.weekday,
    })),
  ),
  languages,
};

await mkdir(new URL('data/', root), { recursive: true });
await writeFile(new URL('data/github.json', root), JSON.stringify(data, null, 2));
console.log(`Saved data for ${username}: ${data.total} contributions, ${data.repos} public repos.`);
