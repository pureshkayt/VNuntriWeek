import { Body, Controller, Get, Inject, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  idSchema,
  replaceListItemProductSchema,
  updateListItemSchema,
  type UpdateListItemInput,
} from '@nutriweek/shared';

import { CurrentUser } from '../../common/auth/types.js';
import type { AuthUser } from '../../common/auth/types.js';
import { unprocessable } from '../../common/errors/app-error.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { SHOPPING_SERVICE_TOKEN, ShoppingService, type ShoppingListView } from './shopping.service.js';

/**
 * Позиция задаётся путём. Если клиент продублировал itemId в теле и он не
 * совпадает — это ошибка клиента, а не наша догадка, что он имел в виду.
 */
function assertItemIdMatchesPath(bodyItemId: string | undefined, pathItemId: string): void {
  if (bodyItemId !== undefined && bodyItemId !== pathItemId) {
    throw unprocessable('itemId в теле запроса не совпадает с itemId в URL', { bodyItemId, pathItemId });
  }
}

@ApiTags('shopping-lists')
@Controller('shopping-lists')
export class ShoppingController {
  constructor(@Inject(SHOPPING_SERVICE_TOKEN) private readonly shopping: ShoppingService) {}

  @Get()
  @ApiOperation({ summary: 'Списки покупок пользователя' })
  list(@CurrentUser() user: AuthUser) {
    return this.shopping.list(user.id);
  }

  @Get(':listId')
  @ApiOperation({ summary: 'Список покупок с группировкой по сетям' })
  view(
    @CurrentUser() user: AuthUser,
    @Param('listId', new ZodValidationPipe(idSchema)) listId: string,
  ): Promise<ShoppingListView> {
    return this.shopping.view(user.id, listId);
  }

  @Patch('items/:itemId')
  @ApiOperation({ summary: 'Отметить/исключить позицию или изменить количество упаковок' })
  updateItem(
    @CurrentUser() user: AuthUser,
    @Param('itemId', new ZodValidationPipe(idSchema)) itemId: string,
    @Body(new ZodValidationPipe(updateListItemSchema)) input: UpdateListItemInput,
  ) {
    assertItemIdMatchesPath(input.itemId, itemId);
    return this.shopping.updateItem(user.id, itemId, {
      isChecked: input.isChecked,
      isExcluded: input.isExcluded,
      quantityPackages: input.quantityPackages,
    });
  }

  @Post('items/:itemId/product')
  @ApiOperation({ summary: 'Заменить товар в списке (цена берётся из актуальной цены товара)' })
  replaceProduct(
    @CurrentUser() user: AuthUser,
    @Param('itemId', new ZodValidationPipe(idSchema)) itemId: string,
    @Body(new ZodValidationPipe(replaceListItemProductSchema)) input: { itemId?: string; productId: string },
  ) {
    assertItemIdMatchesPath(input.itemId, itemId);
    return this.shopping.replaceItemProduct(user.id, itemId, input.productId);
  }

  @Post(':listId/close')
  @ApiOperation({ summary: 'Закрыть список' })
  close(
    @CurrentUser() user: AuthUser,
    @Param('listId', new ZodValidationPipe(idSchema)) listId: string,
  ) {
    return this.shopping.close(user.id, listId);
  }
}
