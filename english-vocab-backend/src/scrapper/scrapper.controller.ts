import {
  ConflictException,
  Controller,
  Logger,
  Param,
  ParseIntPipe,
  Post,
  BadRequestException,
  UseGuards,
} from '@nestjs/common';
import { ScrapperService } from './scrapper.service';
import WordEntity from '../words/dto/word.entity';
import { ScraperApiKeyGuard } from './scraper-api-key.guard';

const MAX_WORDS_PER_REQUEST = 100;
const MAX_WORD_LENGTH = 100;

@Controller('scrapper')
@UseGuards(ScraperApiKeyGuard)
export class ScrapperController {
  private readonly logger = new Logger(ScrapperController.name);
  /** The scraper drives a single shared browser page, so only one job may run at a time. */
  private busy = false;

  constructor(private readonly scrapperService: ScrapperService) {
    // empty
  }

  @Post('load-default')
  public async loadDefault() {
    return this.exclusive(async () => {
      this.logger.log('POST /scrapper/load-default - loading default words');
      await this.scrapperService.loadDefaultWords();
      this.logger.log('Default words loaded');
    });
  }

  @Post('fetch-next/:number')
  public async fetchNext(@Param('number', ParseIntPipe) number: number) {
    if (number < 1 || number > MAX_WORDS_PER_REQUEST) {
      throw new BadRequestException(`number must be between 1 and ${MAX_WORDS_PER_REQUEST}`);
    }

    return this.exclusive(async () => {
      this.logger.log(`POST /scrapper/fetch-next/${number} - fetching next words`);
      const words: WordEntity[] = [];
      for (let i = 0; i < number; i++) {
        const fetched: WordEntity[] | null = await this.scrapperService.fetchNextWord();

        if (fetched) {
          words.push(...fetched);
        }
      }
      this.logger.log(`Fetched total words: ${words.length}`);
      return { words };
    });
  }

  @Post('scrape/:word')
  public async scrape(@Param('word') word: string) {
    if (!word || word.length > MAX_WORD_LENGTH) {
      throw new BadRequestException(`word must be between 1 and ${MAX_WORD_LENGTH} characters`);
    }

    return this.exclusive(async () => {
      this.logger.log(`POST /scrapper/scrape/${word}`);
      const result = await this.scrapperService.scrapeWord(word);
      this.logger.debug(
        `Scrape result for ${word}: urlWord=${result.urlWord}, toFetch=${result.toFetch?.length ?? 0}, words=${result.words?.length ?? 0}`,
      );
      return result;
    });
  }

  @Post('update-other-forms')
  public async save() {
    return this.exclusive(async () => {
      this.logger.log('POST /scrapper/update-other-forms - starting update');
      await this.scrapperService.updateOtherFormsForAllWords();
      this.logger.log('Finished updating other forms for all words');
    });
  }

  private async exclusive<T>(job: () => Promise<T>): Promise<T> {
    if (this.busy) throw new ConflictException('Another scraper job is already running');
    this.busy = true;
    try {
      return await job();
    } finally {
      this.busy = false;
    }
  }
}
