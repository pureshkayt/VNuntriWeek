import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ingredientQuerySchema, type IngredientQueryInput, RATE_LIMIT } from '@nutriweek/shared';

import { Public, RateLimit } from '../../common/auth/types.js';
import { CONFIG_TOKEN, type ConfigService } from '../../common/config/config.service.js';
import { badRequest, integrationUnavailable } from '../../common/errors/app-error.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { REFERENCE_SERVICE_TOKEN, type ReferenceService } from './reference.service.js';

@ApiTags('reference')
@Controller('reference')
export class ReferenceController {
  constructor(
    @Inject(REFERENCE_SERVICE_TOKEN) private readonly reference: ReferenceService,
    @Inject(CONFIG_TOKEN) private readonly config: ConfigService,
  ) {}

  @Get('enums')
  @Public()
  @RateLimit({ max: RATE_LIMIT.defaultMax, windowMs: RATE_LIMIT.defaultWindowMs })
  @ApiOperation({ summary: 'Справочник enum-значений и значения по умолчанию' })
  enums() {
    return this.reference.enums();
  }

  @Get('allergens')
  @Public()
  @ApiOperation({ summary: 'Справочник аллергенов' })
  allergens() {
    return this.reference.allergens();
  }

  @Get('restrictions')
  @Public()
  @ApiOperation({ summary: 'Справочник диетических ограничений' })
  restrictions() {
    return this.reference.restrictions();
  }

  @Get('units')
  @Public()
  @ApiOperation({ summary: 'Справочник единиц измерения с переводом в граммы и миллилитры' })
  units() {
    return this.reference.units();
  }

  @Get('equipment')
  @Public()
  @ApiOperation({ summary: 'Справочник кухонного оборудования' })
  equipment() {
    return this.reference.equipment();
  }

  @Get('tags')
  @Public()
  @ApiOperation({ summary: 'Справочник меток рецептов' })
  tags() {
    return this.reference.tags();
  }

  @Get('ingredients')
  @Public()
  @ApiOperation({ summary: 'Поиск по справочнику ингредиентов' })
  ingredients(@Query(new ZodValidationPipe(ingredientQuerySchema)) query: IngredientQueryInput) {
    return this.reference.ingredients(query);
  }

  /**
   * Подсказки городов для поля «город» в UI: прокси к Яндекс.Геокодеру.
   * Ключ держится на сервере (GEOCODER_API_KEY); без ключа эндпоинт честно
   * отвечает 503, а интерфейс откатывается к обычному полю ввода.
   */
  @Get('geo/suggest')
  @ApiOperation({ summary: 'Подсказки населённых пунктов (Яндекс.Геокодер)' })
  async geoSuggest(@Query('q') q: string | undefined): Promise<{ suggestions: string[] }> {
    const text = (q ?? '').trim();
    if (text.length < 2) return { suggestions: [] };
    const key = this.config.env.GEOCODER_API_KEY;
    if (!key) {
      throw integrationUnavailable(
        'Подсказки городов недоступны: не настроен ключ Яндекс.Геокодера (GEOCODER_API_KEY). Поле города остаётся ручным вводом.',
      );
    }
    const url = new URL('https://suggest-maps.yandex.ru/v1/suggest');
    url.searchParams.set('apikey', key);
    url.searchParams.set('text', text);
    url.searchParams.set('types', 'locality');
    url.searchParams.set('lang', 'ru_RU');
    url.searchParams.set('results', '8');
    let body: { results?: { text: string }[] };
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (!response.ok) throw badRequest(`Геокодер ответил кодом ${response.status}`);
      body = (await response.json()) as { results?: { text: string }[] };
    } catch (error) {
      if (error instanceof Error && error.message.includes('Геокодер ответил')) throw error;
      throw integrationUnavailable('Геокодер недоступен: подсказки временно отключены.');
    }
    return { suggestions: (body.results ?? []).map((item) => item.text).filter(Boolean) };
  }
}
