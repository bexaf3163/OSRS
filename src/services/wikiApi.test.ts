import { expect, it } from 'vitest';
import { fetchStores, type FetchFn } from './wikiApi';

it('a trader who only buys the item is not a shop (the Wiki gives it a price of 10,000,000,000)', async () => {
  const lines = [
    { sold_by: ['Fritz the Glassblower'], store_sell_price: '10000000000', store_stock: 'N/A', store_currency: 'Coins' },
    { sold_by: ['Silk trader.'], store_sell_price: '2', store_stock: '10', store_currency: 'Coins' },
  ];
  const fetchFn = ((url: string) => Promise.resolve(new Response(JSON.stringify({ bucket: decodeURIComponent(url).includes('storeline') ? lines : [] })))) as unknown as FetchFn;
  expect((await fetchStores(fetchFn, 'Silk')).map((s) => s.shopName)).toEqual(['Silk trader.']);
});
