import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const generatedFile = path.resolve(scriptDirectory, '../../english-vocab-app/graphql/gql-generated.ts');
const source = await readFile(generatedFile, 'utf8');
const compatibleSource = source.replace(
  /^\/\/ @ts-ignore\r?\nexport function use\w+SuspenseQuery\([\s\S]*?^export type \w+SuspenseQueryHookResult = ReturnType<typeof use\w+SuspenseQuery>;\r?\n/gm,
  '',
);

if (compatibleSource !== source) await writeFile(generatedFile, compatibleSource);
