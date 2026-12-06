import { Body, Controller, Get, Inject, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { idSchema, recalcBasketSchema } from '@nutriweek/shared';

import { CurrentUser } from '../../common/auth/types.js';
import type { AuthUser } from '../../common/auth/types.js';
import { RateLimit } from '../../common/auth/types.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { BASKET_SERVICE_TOKEN, BasketService, type BasketView } from './basket.service.js';

@ApiTags('basket')
@Controller('baskets')
export class BasketController {
  constructor(@Inject(BASKET_SERVICE_TOKEN) private readonly baskets: BasketService) {}

  @Post('recalc')
  @RateLimit({ max: 10, windowMs: 60_000 })
  @ApiOperation({
    summary: 'Рассчитать корзину по рациону',
    description:
      'Считает спрос по ингредиентам, учитывает кладовую, подбирает товары по актуальным ценам, ' +
      'учитывает упаковки (перепкуп отмечается), доставку и минимальную сумму заказа. ' +
      'Если товара нет в ценах — позиция попадает в unmetDemands, а не заменяется выдуманной ценой.',
  })
  recalc(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(recalcBasketSchema)) input: { mealPlanId: string; idempotencyKey?: string },
  ): Promise<BasketView> {
    return this.baskets.compute(user.id, input.mealPlanId, {});
  }

  @Get('latest/:planId')
  @ApiOperation({ summary: 'Последняя корзина рациона' })
  latest(
    @CurrentUser() user: AuthUser,
    @Param('planId', new ZodValidationPipe(idSchema)) planId: string,
  ): Promise<BasketView | null> {
    return this.baskets.latest(user.id, planId);
  }

  @Get(':basketId')
  @ApiOperation({ summary: 'Корзина по идентификатору' })
  byId(
    @CurrentUser() user: AuthUser,
    @Param('basketId', new ZodValidationPipe(idSchema)) basketId: string,
  ): Promise<BasketView> {
    return this.baskets.view(basketId, user.id);
  }
}
