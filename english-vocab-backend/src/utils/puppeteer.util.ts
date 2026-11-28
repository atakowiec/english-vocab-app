import puppeteer, { Browser, Page } from 'puppeteer';

let page: Page | null = null;
let browser: Browser | null = null;
/** Shared while the browser is starting, so concurrent first calls don't launch two browsers. */
let starting: Promise<Page> | null = null;

export async function getPage() {
  if (page) return page;

  starting ??= (async () => {
    browser ??= await puppeteer.launch({ headless: true });
    page = await browser.newPage();
    return page;
  })().finally(() => {
    starting = null;
  });

  return starting;
}

export async function openPage(url: string) {
  const page = await getPage();
  await page.goto(url, { waitUntil: 'networkidle2' });

  return page;
}

export async function closePage() {
  if (page) {
    await page.close();
    page = null;
  }
}

export async function closeBrowser() {
  // Close the page before the browser; closing a page of an already closed browser throws.
  await closePage();

  if (browser) {
    await browser.close();
    browser = null;
  }
}

export function evaluate(): FetchResponse {
  function querySelectorAllText(selector: string, base: ParentNode): string[] {
    return [...base.querySelectorAll<HTMLElement>(selector)].filter(Boolean).map((e) => e.innerText);
  }

  const allTypes = [...document.querySelectorAll<HTMLElement>(`.pr.dictionary[data-id="cldpl"] .entry-body__el`)];
  const otherForms: string[] = [];

  const words = allTypes
    .map((type) => {
      const word = type.querySelector<HTMLElement>('.di-title')!.innerText;
      const typeText = type.querySelector<HTMLElement>('.pos.dpos')?.innerText;
      otherForms.push(...querySelectorAllText('.inf.dinf', type), word);

      return [...type.querySelectorAll<HTMLElement>('.sense-block')].map((translationBlock) => {
        const isDifferent = !!translationBlock.querySelector('.sense-body .dphrase-block');
        const otherWord = translationBlock.querySelector<HTMLElement>('.phrase.dphrase')?.innerText;
        const currentWord = isDifferent && otherWord ? otherWord : word;

        const tags = querySelectorAllText('.gc.dgc', translationBlock);
        const level = translationBlock.querySelector<HTMLElement>('.def-head .epp-xref')?.innerText;
        const definition = translationBlock.querySelector<HTMLElement>('.def-block .def.ddef_d')?.innerText;
        const translation = translationBlock.querySelector<HTMLElement>('.def-block .trans.dtrans')?.innerText;
        const examples = querySelectorAllText('.def-block .examp.dexamp .eg.deg', translationBlock);

        return {
          word: currentWord,
          tags,
          definition,
          translation,
          level,
          examples,
          type: typeText,
          otherForms: [...new Set([...otherForms, currentWord])],
        };
      });
    })
    .flat();

  const toFetch = [...document.querySelectorAll<HTMLAnchorElement>('a')]
    .map((a) => a.href)
    .filter((u) => u.startsWith('https://dictionary.cambridge.org/dictionary/english-polish/'))
    .map((u) => u.replace('https://dictionary.cambridge.org/dictionary/english-polish/', ''))
    .filter(Boolean)
    .filter((u) => !u.includes('?') && !u.includes('#'));

  return {
    words,
    toFetch,
  };
}

export type FetchResponse = {
  words: {
    word: string | undefined;
    tags: string[];
    definition: string | undefined;
    translation: string | undefined;
    level: string | undefined;
    examples: string[];
    type: string | undefined;
    otherForms: string[];
  }[];
  toFetch: string[];
};
