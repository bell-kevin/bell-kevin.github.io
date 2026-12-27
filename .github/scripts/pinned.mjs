// Writes the repositories pinned on Kevin's GitHub profile into index.html,
// between the two "pinned" comments. The workflow pinned.yml runs it every day.
// If GitHub can't be read, or nothing is pinned, the page keeps its last list.
import { readFile, writeFile } from 'node:fs/promises';

const LOGIN = 'bell-kevin';
const PAGE = new URL('../../index.html', import.meta.url);
const START = '<!-- pinned:start -->';
const END = '<!-- pinned:end -->';
const QUERY = `query ($login: String!) {
  user(login: $login) {
    pinnedItems(first: 6, types: REPOSITORY) {
      nodes { ... on Repository { name description url homepageUrl isPrivate } }
    }
  }
}`;

const escape = (text) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** "private-home-llm" reads as "Private home LLM". */
function title(name) {
  const words = name.replace(/[-_]+/g, ' ').replace(/\b(ai|llm|api|sql|cli|ui)\b/gi, (word) => word.toUpperCase());
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The page names no programming languages, so "a game, in Go and SDL2." becomes "a game." */
function plain(description) {
  const language = String.raw`(?:C\+\+|C#|C|Go|Rust|Python|TypeScript|JavaScript|Java|Kotlin|Swift|PHP|Ruby|SQL)`;
  const phrase = new RegExp(String.raw`,?\s+(?:written |made |built )?(?:in|with|using) ${language}(?:(?:,? and |, | \+ )[\w+#.]*[\w+#])*(?![\w+#])`, 'g');
  return (description ?? '').replace(phrase, '').trim();
}

function link(address, host) {
  try {
    const url = new URL(address);
    return url.protocol === 'https:' && (!host || url.hostname === host) ? url.href : '';
  } catch {
    return '';
  }
}

function item(repository) {
  const name = escape(title(repository.name));
  const links = [
    [link(repository.homepageUrl), 'Visit the site'],
    [link(repository.url, 'github.com'), 'See the code'],
  ]
    .filter(([address]) => address)
    .map(([address, label]) => `<a href="${escape(address)}">${label}<span class="hidden">: ${name}</span></a>`);
  const description = escape(plain(repository.description));
  return `        <li>
          <h3>${name}</h3>${description && `\n          <p>${description}</p>`}
          <p class="links">${links.join(' ')}</p>
        </li>`;
}

async function pinned() {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'User-Agent': LOGIN },
    body: JSON.stringify({ query: QUERY, variables: { login: LOGIN } }),
  });
  const result = await response.json();
  const nodes = result.data?.user?.pinnedItems?.nodes;
  if (!response.ok || result.errors || !nodes) throw new Error(`GitHub answered ${response.status}: ${JSON.stringify(result.errors ?? result)}`);
  return nodes.filter((repository) => repository?.name && !repository.isPrivate);
}

const repositories = await pinned();
if (repositories.length === 0) {
  console.log('Nothing is pinned, so the page keeps its last list.');
} else {
  const page = await readFile(PAGE, 'utf8');
  const from = page.indexOf(START);
  const to = page.indexOf(END);
  if (from < 0 || to < from) throw new Error('index.html has lost its "pinned" comments.');
  const list = `${START}\n${repositories.map(item).join('\n')}\n        `;
  await writeFile(PAGE, page.slice(0, from) + list + page.slice(to));
  console.log(`Pinned: ${repositories.map((repository) => repository.name).join(', ')}`);
}
