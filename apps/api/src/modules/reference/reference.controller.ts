import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ingredientQuerySchema, type IngredientQueryInput, RATE_LIMIT } from '@nutriweek/shared';

import { Public, RateLimit } from '../../common/auth/types.js';
import { CONFIG_TOKEN, type ConfigService } from '../../common/config/config.service.js';
import { PRISMA_TOKEN, type PrismaService } from '../../common/db/prisma.service.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { REFERENCE_SERVICE_TOKEN, type ReferenceService } from './reference.service.js';

@ApiTags('reference')
@Controller('reference')
export class ReferenceController {
  constructor(
    @Inject(REFERENCE_SERVICE_TOKEN) private readonly reference: ReferenceService,
    @Inject(CONFIG_TOKEN) private readonly config: ConfigService,
    @Inject(PRISMA_TOKEN) private readonly db: PrismaService,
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
   * Подсказки городов для поля «город» в UI. Основной источник — Яндекс.Геокодер
   * (ключ GEOCODER_API_KEY на сервере). Если геокодер недоступен или ключ ограничен,
   * честно откатываемся к городам из каталога магазинов: подсказки работают всегда,
   * а источник указан в ответе.
   */
  @Get('geo/suggest')
  @RateLimit({max:60,windowMs:60_000})
  @ApiOperation({ summary: 'Подсказки населённых пунктов (геокодер или города каталога магазинов)' })
  async geoSuggest(
    @Query('q') q: string | undefined,
  ): Promise<{ suggestions: string[]; source: 'geocoder' | 'store_cities' | 'city_reference' }> {
    const text = (q ?? '').trim();
    if (text.length < 2) return { suggestions: [], source: 'store_cities' };

    const key = this.config.env.GEOCODER_API_KEY;
    let suggestions: string[] = [];
    let fromGeocoder = false;
    if (key) {
      const url = new URL('https://geocode-maps.yandex.ru/1.x/');
      url.searchParams.set('apikey', key);
      url.searchParams.set('geocode', text.slice(0,120));
      url.searchParams.set('format', 'json');
      url.searchParams.set('kind', 'locality');
      url.searchParams.set('lang', 'ru_RU');
      url.searchParams.set('results', '8');
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
        if (response.ok) {
          const body = (await response.json()) as {response?:{GeoObjectCollection?:{featureMember?:{GeoObject?:{name?:string;metaDataProperty?:{GeocoderMetaData?:{kind?:string}}}}[]}}};
          suggestions = [...new Set((body.response?.GeoObjectCollection?.featureMember ?? [])
            .filter(m=>m.GeoObject?.metaDataProperty?.GeocoderMetaData?.kind==='locality')
            .flatMap(m=>m.GeoObject?.name ? [m.GeoObject.name] : []))];
          fromGeocoder = suggestions.length > 0;
        }
      } catch {
        // Геокодер недоступен или ограничил ключ — переходим к локальному источнику.
      }
    }

    if (fromGeocoder) return { suggestions, source: 'geocoder' };

    if (suggestions.length === 0) {
      const rows = await this.db.retailerStore.findMany({
        where: { city: { contains: text, mode: 'insensitive' } },
        select: { city: true },
        distinct: ['city'],
        take: 8,
      });
      suggestions = rows.map((row) => row.city);
      if (suggestions.length > 0) return { suggestions, source: 'store_cities' };
    }
    // Последний фолбэк — справочный список крупных городов: это справочная
    // информация (как enum-подписи), а не «данные о магазине»; наличие цен
    // в городе UI и так помечает демо-каталогом.
    suggestions = CITY_FALLBACK.filter((name) => name.toLowerCase().includes(text.toLowerCase())).slice(0, 8);
    return { suggestions, source: 'city_reference' };
  }
}

/** Справочный список крупных городов для подсказок, когда геокодер недоступен. */
const CITY_FALLBACK = [
  'Москва',
  'Санкт-Петербург',
  'Новосибирск',
  'Екатеринбург',
  'Казань',
  'Нижний Новгород',
  'Челябинск',
  'Уфа',
  'Самара',
  'Ростов-на-Дону',
  'Омск',
  'Красноярск',
  'Воронеж',
  'Пермь',
  'Волгоград',
  'Барнаул',
  'Владивосток',
  'Иркутск',
  'Хабаровск',
  'Тюмень',
];
