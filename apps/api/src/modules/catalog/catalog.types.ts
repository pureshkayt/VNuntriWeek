import type {
  IngredientProductLinkModel,
  ProductAvailabilityModel,
  ProductPriceModel,
  RetailerProductModel,
} from '../../generated/prisma/models.js';

/** Строка товара вместе с подключёнными ценой, наличием и связями с ингредиентами. */
export interface ProductRow extends RetailerProductModel {
  retailer: { code: string; nameRu: string };
  prices: ProductPriceModel[];
  availability: ProductAvailabilityModel[];
  ingredientLinks: (IngredientProductLinkModel & { ingredient: { id: string; nameRu: string } })[];
}

/** Товар в том виде, в котором его показывает интерфейс и бот. */
export interface ProductView {
  id: string;
  retailerCode: string;
  retailerNameRu: string;
  externalProductId: string;
  titleRu: string;
  brand: string | null;
  category: string;
  barcode: string | null;
  packageQuantity: number;
  packageGrams: number | null;
  packageMl: number | null;
  compositionRu: string | null;
  compositionKnown: boolean;
  nutritionKnown: boolean;
  allergensKnown: boolean;
  sourceType: string;
  sourceName: string;
  imageUrl: string | null;
  priceKopecks: number | null;
  oldPriceKopecks: number | null;
  discountPercent: number | null;
  promoNote: string | null;
  priceFetchedAt: string | null;
  staleAfterHours: number | null;
  availability: string;
  availabilityConfirmed: boolean;
  availabilityCheckedAt: string | null;
  ingredients: { ingredientId: string; nameRu: string; matchScore: number }[];
}
